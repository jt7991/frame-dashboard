import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, stat, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { FrameApi } from "./api.js";
import { deadlineSignal, delay, errorCode, log, RelayError, validCommand, type DoorCommand, type DoorEvent, type Kind, type RemoteEvent } from "./core.js";
import { HlsEncoder, parsePlaylist, probeVideoCodec, type VideoCrop } from "./media.js";

export interface LiveSource { video: Readable; audio: Readable; codec: number; fps: number }
export interface LiveDriver {
  open(signal: AbortSignal): Promise<LiveSource>;
  stop(): Promise<void>;
}
type RelayApi = Pick<FrameApi, "createEvent" | "upload" | "stop"> & Partial<Pick<FrameApi, "failCommand">>;
interface RelayConfig { serial: string; ffmpeg: string; tempDir: string; videoCrop?: VideoCrop }

export class Relay {
  private active?: Promise<void>;
  private abort?: AbortController;
  private quietUntil = 0;
  private shuttingDown = false;
  private terminalFailed = false;
  private lastSuccess = false;
  private pending?: DoorCommand;
  private readonly seen = new Map<string, number>();
  constructor(private readonly config: RelayConfig, private readonly driver: LiveDriver, private readonly api: RelayApi,
    private readonly run: (kind: DoorEvent["kind"], signal: AbortSignal, command?: DoorCommand) => Promise<void> =
      (kind, signal, command) => this.session(kind, signal, command), private readonly fatal: () => void = () => {}) {}

  signal(serial: string, state: boolean, kind: Kind): boolean {
    if (serial !== this.config.serial || state !== true) return false;
    if (this.active || this.shuttingDown || Date.now() < this.quietUntil) {
      log(`Doorbell ${kind} signal received; session active, stopping, or debouncing.`);
      return false;
    }
    log(`Doorbell ${kind} signal received; starting live video.`);
    this.quietUntil = Date.now() + 8000;
    this.start(kind);
    return true;
  }

  request(command: DoorCommand): boolean {
    const now = Date.now();
    if (this.shuttingDown || !validCommand(command) || Date.parse(command.expiresAt) <= now) return false;
    for (const [id, until] of this.seen) if (until <= now) this.seen.delete(id);
    if (this.seen.has(command.id) || this.seen.size >= 256) return false;
    this.seen.set(command.id, Date.parse(command.expiresAt));
    this.pending = { ...command };
    if (this.active) this.abort?.abort();
    else this.startPending();
    return true;
  }

  private startPending(): void {
    const command = this.pending;
    this.pending = undefined;
    if (!this.shuttingDown && command && Date.parse(command.expiresAt) > Date.now()) this.start("manual", command);
  }

  private start(kind: DoorEvent["kind"], command?: DoorCommand): void {
    const controller = new AbortController();
    this.abort = controller;
    this.lastSuccess = false;
    this.active = Promise.resolve().then(() => {
      controller.signal.throwIfAborted();
      if (command && Date.parse(command.expiresAt) <= Date.now()) throw new RelayError("command_expired");
      return this.run(kind, controller.signal, command);
    })
      .then(() => { this.lastSuccess = !this.terminalFailed; })
      .catch((error: unknown) => log(`Live session ended: ${errorCode(error)}.`))
      .finally(() => {
        this.active = undefined; this.abort = undefined;
        this.quietUntil = Math.max(this.quietUntil, Date.now() + 3000);
        this.startPending();
        if (!this.active && !this.shuttingDown) log("Waiting for a ring, person, or tablet request.");
      });
  }

  async idle(): Promise<boolean> { while (this.active) await this.active; return this.lastSuccess; }
  async shutdown(): Promise<void> {
    this.shuttingDown = true; this.pending = undefined; this.abort?.abort(); await this.active;
  }

  private async localCleanup(work: Promise<void> | undefined): Promise<void> {
    try { await work; }
    catch (error) {
      if (!this.terminalFailed) {
        this.terminalFailed = true; this.shuttingDown = true; this.pending = undefined; this.abort?.abort();
        this.fatal();
      }
      throw error;
    }
  }

  private async session(kind: DoorEvent["kind"], shutdown: AbortSignal, command?: DoorCommand): Promise<void> {
    const started = Date.now();
    const startupDeadline = command ? Math.min(started + 15_000, Date.parse(command.expiresAt)) : started + 15_000;
    const maximumEnd = started + 45_000;
    const lifetime = deadlineSignal(maximumEnd, shutdown);
    let remote: RemoteEvent | undefined;
    let encoder: HlsEncoder | undefined;
    let directory: string | undefined;
    let next = 0;
    try {
      log(`Opening live video (${kind}).`);
      const event: DoorEvent = command ? { eventId: command.id, kind: "manual", commandId: command.id, occurredAt: new Date(started).toISOString() } :
        { eventId: randomUUID(), kind: kind as Kind, occurredAt: new Date(started).toISOString() };
      remote = await this.api.createEvent(event,
        deadlineSignal(Math.min(startupDeadline, Date.now() + 6000), lifetime));
      lifetime.throwIfAborted();
      if (Date.now() >= startupDeadline) throw new RelayError("live_startup_expired");
      const expires = Math.min(maximumEnd, Date.parse(remote.expiresAt) - 3000);
      const source = await this.driver.open(deadlineSignal(startupDeadline, lifetime));
      lifetime.throwIfAborted();
      if (Date.now() >= startupDeadline) throw new RelayError("live_startup_expired");
      source.audio.on("error", () => {}); source.audio.resume();
      const codec = await probeVideoCodec(source.video, source.codec, deadlineSignal(startupDeadline, lifetime));
      directory = await mkdtemp(join(this.config.tempDir, "live-"));
      lifetime.throwIfAborted();
      if (Date.now() >= startupDeadline) throw new RelayError("live_startup_expired");
      const crop = command ? (command.camera === "top" ? "top-half" : "bottom-half") : this.config.videoCrop;
      encoder = new HlsEncoder(this.config.ffmpeg, directory, codec, source.fps, source.video, crop);
      live: while (!lifetime.aborted && Date.now() < expires) {
        encoder.check();
        if (next === 0 && Date.now() >= startupDeadline) throw new RelayError(command ? "command_expired" : "live_startup_exceeded_15_seconds");
        const endedAtRead = encoder.ended;
        let playlist = "";
        try { playlist = await readFile(join(directory, "playlist.m3u8"), "utf8"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new RelayError("playlist_read_failed"); }
        const entries = playlist ? parsePlaylist(playlist).filter((entry) => entry.sequence >= next) : [];
        for (const entry of entries) {
          lifetime.throwIfAborted();
          if (entry.sequence !== next) throw new RelayError("missing_segment_abort_without_skipping");
          const path = join(directory, entry.filename);
          const info = await stat(path);
          if (!info.isFile() || info.size > 2_000_000 || info.size < 188) throw new RelayError("invalid_segment_size");
          const until = Math.min(info.mtimeMs + 6000, Date.now() + 5000, expires, next === 0 ? startupDeadline : Infinity);
          if (Date.now() >= until) throw new RelayError("segment_no_longer_fresh");
          const video = await readFile(path);
          lifetime.throwIfAborted();
          try { await this.api.upload(remote.id, next, entry.duration, video, deadlineSignal(until, lifetime)); }
          catch (error) {
            if (Date.now() >= expires && next > 0 && !shutdown.aborted) break live;
            throw error;
          }
          next++;
          if (next === 1) log("Live video: first complete silent segment uploaded.");
        }
        if (encoder.ended) { encoder.check(); if (!endedAtRead) continue; break; }
        try { await delay(150, lifetime); }
        catch (error) { if (!lifetime.aborted) throw error; }
      }
      if (shutdown.aborted) throw new RelayError("session_cancelled");
      if (next === 0) throw new RelayError("no_live_video_uploaded");
      log(`Live video finished (${next} segments).`);
    } finally {
      const results = await Promise.allSettled([
        this.localCleanup(encoder?.stop()), this.localCleanup(this.driver.stop()),
        remote ? this.api.stop(remote.id, deadlineSignal(Date.now() + 3000)) :
          command ? this.api.failCommand?.(command.id, deadlineSignal(Date.now() + 3000)) : Promise.resolve(),
      ]);
      for (const result of results) if (result.status === "rejected") {
        log(`Cleanup: ${errorCode(result.reason)}.`);
      }
      if (directory) {
        try { await rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); }
        catch { log("Cleanup: temporary_video_removal_failed."); }
      }
    }
  }
}
