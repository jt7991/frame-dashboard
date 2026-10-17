import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, stat, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { FrameApi } from "./api.js";
import { deadlineSignal, delay, errorCode, log, RelayError, type Kind, type RemoteEvent } from "./core.js";
import { HlsEncoder, parsePlaylist, type VideoCrop } from "./media.js";

export interface LiveSource { video: Readable; audio: Readable; codec: number; fps: number }
export interface LiveDriver {
  open(signal: AbortSignal): Promise<LiveSource>;
  stop(): Promise<void>;
}
type RelayApi = Pick<FrameApi, "createEvent" | "upload" | "stop">;
interface RelayConfig { serial: string; ffmpeg: string; tempDir: string; videoCrop?: VideoCrop }

export class Relay {
  private active?: Promise<void>;
  private abort?: AbortController;
  private quietUntil = 0;
  private shuttingDown = false;
  private lastSuccess = false;
  constructor(private readonly config: RelayConfig, private readonly driver: LiveDriver, private readonly api: RelayApi,
    private readonly run: (kind: Kind, signal: AbortSignal) => Promise<void> = (kind, signal) => this.session(kind, signal)) {}

  signal(serial: string, state: boolean, kind: Kind): boolean {
    if (serial !== this.config.serial || state !== true || this.active || this.shuttingDown || Date.now() < this.quietUntil) return false;
    this.abort = new AbortController();
    this.lastSuccess = false;
    this.quietUntil = Date.now() + 8000;
    this.active = Promise.resolve().then(() => this.run(kind, this.abort!.signal))
      .then(() => { this.lastSuccess = true; })
      .catch((error: unknown) => log(`Live session ended: ${errorCode(error)}.`))
      .finally(() => {
        this.active = undefined; this.abort = undefined;
        this.quietUntil = Math.max(this.quietUntil, Date.now() + 3000);
        if (!this.shuttingDown) log("Waiting for a ring or person signal.");
      });
    return true;
  }

  async idle(): Promise<boolean> { await this.active; return this.lastSuccess; }
  async shutdown(): Promise<void> {
    this.shuttingDown = true; this.abort?.abort(); await this.active;
  }

  private async session(kind: Kind, shutdown: AbortSignal): Promise<void> {
    const started = Date.now();
    const startupDeadline = started + 15_000;
    const lifetime = deadlineSignal(started + 45_000, shutdown);
    let remote: RemoteEvent | undefined;
    let encoder: HlsEncoder | undefined;
    let directory: string | undefined;
    let next = 0;
    try {
      log(`Opening live video (${kind}).`);
      remote = await this.api.createEvent({ eventId: randomUUID(), kind, occurredAt: new Date(started).toISOString() },
        deadlineSignal(Math.min(startupDeadline, Date.now() + 6000), lifetime));
      const expires = Math.min(started + 45_000, Date.parse(remote.expiresAt) - 3000);
      const source = await this.driver.open(deadlineSignal(startupDeadline, lifetime));
      source.audio.on("error", () => {}); source.audio.resume();
      directory = await mkdtemp(join(this.config.tempDir, "live-"));
      encoder = new HlsEncoder(this.config.ffmpeg, directory, source.codec, source.fps, source.video, this.config.videoCrop);
      live: while (!lifetime.aborted && Date.now() < expires) {
        encoder.check();
        if (next === 0 && Date.now() >= startupDeadline) throw new RelayError("live_startup_exceeded_15_seconds");
        const endedAtRead = encoder.ended;
        let playlist = "";
        try { playlist = await readFile(join(directory, "playlist.m3u8"), "utf8"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new RelayError("playlist_read_failed"); }
        const entries = playlist ? parsePlaylist(playlist).filter((entry) => entry.sequence >= next) : [];
        for (const entry of entries) {
          if (entry.sequence !== next) throw new RelayError("missing_segment_abort_without_skipping");
          const path = join(directory, entry.filename);
          const info = await stat(path);
          if (!info.isFile() || info.size > 2_000_000 || info.size < 188) throw new RelayError("invalid_segment_size");
          const until = Math.min(info.mtimeMs + 6000, Date.now() + 5000, expires, next === 0 ? startupDeadline : Infinity);
          if (Date.now() >= until) throw new RelayError("segment_no_longer_fresh");
          const video = await readFile(path);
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
        encoder?.stop(), this.driver.stop(),
        remote ? this.api.stop(remote.id, deadlineSignal(Date.now() + 3000)) : Promise.resolve(),
      ]);
      for (const result of results) if (result.status === "rejected") log(`Cleanup: ${errorCode(result.reason)}.`);
      if (directory) {
        try { await rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); }
        catch { log("Cleanup: temporary_video_removal_failed."); }
      }
    }
  }
}
