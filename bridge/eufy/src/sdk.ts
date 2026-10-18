import { CommandName, CommandType, EufySecurity, LogLevel, P2PConnectionType, dummyLogger, type CommandResult, type LoginOptions, type Station } from "eufy-security-client";
import { writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import type { Config } from "./config.js";
import { bounded, deadlineSignal, delay, log, RelayError, type Kind } from "./core.js";
import type { LiveDriver, LiveSource } from "./relay.js";

type Challenge = { type: "mfa" } | { type: "captcha"; id: string; image: string };

export async function initializeSdk(config: Config): Promise<EufySecurity> {
  try { return await bounded(EufySecurity.initialize({
    username: config.eufyEmail, password: config.eufyPassword, country: config.country,
    language: "en", trustedDeviceName: "Frame Windows relay", persistentDir: config.stateDir,
    p2pConnectionSetup: config.p2p === "local" ? P2PConnectionType.ONLY_LOCAL : P2PConnectionType.QUICKEST,
    pollingIntervalMinutes: 0, eventDurationSeconds: 10, acceptInvitations: false,
    logging: { level: LogLevel.Off },
  }, dummyLogger), deadlineSignal(Date.now() + 15_000), "sdk_initialize_timeout_restart_required"); }
  catch (error) {
    if (error instanceof RelayError) throw error;
    throw new RelayError("eufy_initialize_failed_check_region_and_service");
  }
}

async function secretPrompt(message: string): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new RelayError("interactive_login_required_run_in_a_terminal");
  process.stdout.write(message);
  const silent = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const reader = createInterface({ input: process.stdin, output: silent, terminal: true });
  try {
    const answer = await reader.question("", { signal: AbortSignal.timeout(120_000) });
    if (!answer.trim()) throw new RelayError("empty_login_challenge");
    return answer.trim();
  } finally { reader.close(); process.stdout.write("\n"); }
}

export async function loginSdk(client: EufySecurity, config: Config): Promise<void> {
  let challenge: Challenge | undefined;
  const mfa = () => { challenge = { type: "mfa" }; };
  const captcha = (id: string, image: string) => { challenge = { type: "captcha", id, image }; };
  client.on("tfa request", mfa); client.on("captcha request", captcha);
  const captchaPath = join(config.stateDir, "captcha.png");
  try {
    let options: LoginOptions = { force: false };
    for (let attempt = 0; attempt < 4; attempt++) {
      challenge = undefined;
      try { await bounded(client.connect(options), deadlineSignal(Date.now() + 15_000), "sdk_login_timeout_restart_required"); }
      catch (error) {
        if (error instanceof RelayError) throw error;
        throw new RelayError("eufy_login_failed_check_account_and_service");
      }
      const pending = challenge as Challenge | undefined;
      if (!pending) {
        if (!client.isConnected()) throw new RelayError("eufy_login_failed_check_account_and_service");
        try { await bounded(client.getDevice(config.serial), deadlineSignal(Date.now() + 5000), "configured_device_unavailable"); }
        catch { throw new RelayError("configured_device_unavailable"); }
        return;
      }
      if (pending.type === "mfa") {
        options = { force: false, verifyCode: await secretPrompt("Eufy verification code (hidden, 120s): ") };
      } else {
        const base64 = pending.image.replace(/^data:image\/(?:png|jpeg);base64,/, "");
        if (!/^[A-Za-z0-9+/=\r\n]+$/.test(base64) || base64.length > 2_000_000) throw new RelayError("invalid_captcha_image");
        await writeFile(captchaPath, Buffer.from(base64, "base64"), { mode: 0o600 });
        log("Open .state/captcha.png locally to read the Eufy captcha.");
        const captchaCode = await secretPrompt("Eufy captcha text (hidden, 120s): ");
        await unlink(captchaPath).catch(() => {});
        options = { force: false, captcha: { captchaId: pending.id, captchaCode } };
      }
    }
    throw new RelayError("eufy_login_challenge_limit");
  } finally {
    client.off("tfa request", mfa); client.off("captcha request", captcha);
    await unlink(captchaPath).catch(() => {});
  }
}

export class EufyDriver implements LiveDriver {
  private pending?: { resolve: (source: LiveSource) => void; reject: (error: unknown) => void };
  private live?: LiveSource;
  private retired = false;
  private opening = false;
  private starting?: Promise<void>;
  private stopping?: Promise<void>;
  private streamPending = false;
  private restartAfter = 0;
  constructor(private readonly client: EufySecurity, private readonly serial: string,
    signal: (serial: string, state: boolean, kind: Kind) => void, private readonly fatal: () => void) {
    client.setCameraMaxLivestreamDuration(45);
    client.on("push message", (message) => {
      if (message.device_sn !== serial) return;
      // Only numeric classification is safe to log; push payloads can include secrets and images.
      const event = Number.isSafeInteger(message.event_type) ? String(message.event_type) : "unknown";
      log(`Configured doorbell push received (event ${event}).`);
    });
    client.on("device motion detected", (device, state) => {
      if (device.getSerial() === serial && state === true) log("Doorbell reported general motion; waiting for a person or ring signal.");
    });
    client.on("device radar motion detected", (device, state) => {
      if (device.getSerial() === serial && state === true) log("Doorbell reported radar motion; waiting for a person or ring signal.");
    });
    client.on("device rings", (device, state) => signal(device.getSerial(), state, "ring"));
    client.on("device person detected", (device, state, _person) => signal(device.getSerial(), state, "person"));
    client.on("station livestream start", (_station, device, metadata, video, audio) => {
      if (device.getSerial() !== serial) return;
      this.streamPending = true;
      video.on("error", () => {});
      audio.on("error", () => {}); audio.resume();
      if (this.live?.video === video) return;
      if (this.retired || !this.pending || this.live) {
        video.on("error", () => {}); video.destroy();
        if (!this.live) void this.stop().catch(() => {});
        return;
      }
      log(metadata.videoCodec === 0 ? "SDK reports camera stream codec: H.264." :
        metadata.videoCodec === 1 ? "SDK reports camera stream codec: H.265; transcoding to H.264." : "SDK reports camera stream codec: unknown (unsupported).");
      const source: LiveSource = { video, audio, codec: metadata.videoCodec, fps: metadata.videoFPS };
      this.live = source;
      this.pending.resolve(source);
    });
    client.on("station livestream stop", (_station, device) => {
      if (device.getSerial() !== serial) return;
      this.streamPending = false;
      if (!this.live) this.pending?.reject(new RelayError("eufy_stream_stopped_before_start"));
    });
    client.on("connection error", () => log("Eufy connection error; check connectivity and account status."));
    client.on("station connection error", () => log("Eufy station connection error."));
    client.on("push connect", () => log("Eufy push connected."));
    client.on("push close", () => log("Eufy push disconnected; automatic alerts need push to reconnect."));
    client.on("tfa request", () => this.retire("eufy_reauthentication_required"));
    client.on("captcha request", () => this.retire("eufy_reauthentication_required"));
  }

  private retire(reason: string): void {
    if (!this.retired) { this.retired = true; log(`${reason}; restart interactively.`); queueMicrotask(this.fatal); }
  }

  private async command(work: Promise<void>, signal: AbortSignal): Promise<void> {
    try { await bounded(work, signal, "sdk_command_timeout_restart_required"); }
    catch (error) {
      if (signal.aborted) this.retire("sdk_command_timeout_restart_required");
      if (error instanceof RelayError) throw error;
      throw new RelayError("eufy_livestream_command_failed");
    }
  }

  async open(signal: AbortSignal): Promise<LiveSource> {
    if (this.retired) throw new RelayError("sdk_retired_restart_required");
    if (this.opening || this.live || this.stopping) throw new RelayError("sdk_already_streaming");
    signal.throwIfAborted(); this.opening = true;
    const ready = new Promise<LiveSource>((resolve, reject) => { this.pending = { resolve, reject }; });
    const commandDeadline = deadlineSignal(Date.now() + 5000);
    let finishDiagnostics = () => {};
    const starting = this.starting = this.command((async () => {
      const settling = this.restartAfter - Date.now();
      if (settling > 0) {
        log("Eufy live startup: allowing the previous camera session to settle.");
        try { await delay(settling, signal); }
        catch { throw new RelayError("live_startup_exceeded_15_seconds"); }
      }
      if (signal.aborted) throw new RelayError("live_startup_exceeded_15_seconds");
      const device = await bounded(this.client.getDevice(this.serial), commandDeadline, "sdk_start_state_timeout_restart_required");
      const station = await bounded(this.client.getStation(device.getStationSerial()), commandDeadline, "sdk_start_state_timeout_restart_required");
      let response: "not observed" | "accepted" | "rejected" = "not observed";
      const state = () => `P2P=${station.isConnected() ? "connected" : "disconnected"}; SDK stream=${station.isLiveStreaming(device) ? "active" : "inactive"}`;
      const matches = (source: Station) => source.getSerial() === station.getSerial();
      const onConnect = (source: Station) => { if (matches(source)) log("Eufy live startup: P2P connected."); };
      const onClose = (source: Station) => { if (matches(source)) log("Eufy live startup: P2P disconnected."); };
      const onVideoError = (_source: Station, channel: number) => {
        if (channel === device.getChannel()) log("Eufy live startup: SDK rejected the camera video stream.");
      };
      const onResult = (source: Station, result: CommandResult) => {
        if (!matches(source) || result.channel !== device.getChannel() ||
            (result.customData?.command?.name !== CommandName.DeviceStartLivestream &&
             result.command_type !== CommandType.CMD_START_REALTIME_MEDIA)) return;
        response = result.return_code === 0 ? "accepted" : "rejected";
        // Never log the SDK result object: custom data can contain private account/device data.
        const code = Number.isSafeInteger(result.return_code) ? String(result.return_code) : "unknown";
        log(`Eufy live start command ${response} (code ${code}).`);
      };
      this.client.on("station connect", onConnect);
      this.client.on("station close", onClose);
      this.client.on("station command result", onResult);
      station.on?.("livestream error", onVideoError);
      finishDiagnostics = () => {
        this.client.off("station connect", onConnect);
        this.client.off("station close", onClose);
        this.client.off("station command result", onResult);
        station.off?.("livestream error", onVideoError);
        if (!this.live) log(`Eufy live startup ended without video: start response=${response}; ${state()}.`);
      };
      log(`Eufy live startup: ${state()}.`);
      this.streamPending = true;
      await this.client.startStationLivestream(this.serial);
      log("Eufy live start request queued; waiting for camera video.");
    })(), commandDeadline);
    try {
      const [, source] = await Promise.all([
        starting,
        bounded(ready, signal, "live_startup_exceeded_15_seconds"),
      ]);
      return source;
    } finally {
      await starting.catch(() => {});
      finishDiagnostics();
      this.starting = undefined;
      this.pending?.reject(new RelayError("eufy_stream_request_finished"));
      this.pending = undefined; this.opening = false;
    }
  }

  async stop(): Promise<void> {
    this.stopping ??= Promise.resolve().then(() => this.stopLive()).finally(() => { this.stopping = undefined; });
    await this.stopping;
  }

  private async disconnectStation(station: Station, signal: AbortSignal): Promise<void> {
    if (!station.isConnected()) throw new RelayError("sdk_station_disconnect_unconfirmed_restart_required");
    let confirm!: () => void;
    const disconnected = new Promise<void>((resolve) => { confirm = resolve; });
    const onClose = (source: Station) => { if (source.getSerial() === station.getSerial()) confirm(); };
    this.client.on("station close", onClose);
    try {
      station.close();
      await bounded(disconnected, signal, "sdk_station_disconnect_timeout_restart_required");
      if (station.isConnected()) throw new RelayError("sdk_station_disconnect_unconfirmed_restart_required");
      this.restartAfter = Date.now() + 1000;
      log("Eufy relay P2P connection reset.");
    } finally { this.client.off("station close", onClose); }
  }

  private async stopLive(): Promise<void> {
    this.pending?.reject(new RelayError("eufy_stream_cancelled"));
    this.pending = undefined;
    await this.starting?.catch(() => {});
    const hadVideo = this.live !== undefined;
    this.live?.video.destroy(); this.live?.audio.destroy(); this.live = undefined;
    if (this.retired) return;
    const deadline = deadlineSignal(Date.now() + 3000);
    let confirm!: () => void;
    const confirmation = new Promise<void>((resolve) => { confirm = resolve; });
    const onStop = (_station: unknown, device: { getSerial(): string }) => {
      if (device.getSerial() === this.serial) confirm();
    };
    let removeAcknowledgement = () => {};
    this.client.on("station livestream stop", onStop);
    try {
      const device = await bounded(this.client.getDevice(this.serial), deadline, "sdk_stop_state_timeout_restart_required");
      const station = await bounded(this.client.getStation(device.getStationSerial()), deadline, "sdk_stop_state_timeout_restart_required");
      const needsConfirmation = this.streamPending || station.isLiveStreaming(device);
      const stopWasSent = station.isConnected() && station.isLiveStreaming(device);
      let acknowledge!: (accepted: boolean) => void;
      const acknowledgement = new Promise<boolean>((resolve) => { acknowledge = resolve; });
      const onResult = (source: Station, result: CommandResult) => {
        if (source.getSerial() === device.getStationSerial() && result.channel === device.getChannel() &&
            result.command_type === CommandType.CMD_STOP_REALTIME_MEDIA) acknowledge(result.return_code === 0);
      };
      this.client.on("station command result", onResult);
      removeAcknowledgement = () => this.client.off("station command result", onResult);
      await this.command(this.client.stopStationLivestream(this.serial), deadline);
      if (needsConfirmation && (hadVideo || stopWasSent)) {
        // The SDK's local stop event fires when STOP is sent, before the camera replies.
        // A start that never delivered video has no local stop event in this SDK.
        const [, accepted] = await Promise.all([
          hadVideo ? bounded(confirmation, deadline, "sdk_stop_confirmation_timeout_restart_required") : Promise.resolve(),
          bounded(acknowledgement, deadline, "sdk_stop_acknowledgement_timeout_restart_required"),
        ]);
        if (!accepted) throw new RelayError("sdk_stop_rejected_restart_required");
        log("Eufy camera stop acknowledged.");
      }
      if (station.isLiveStreaming(device)) throw new RelayError("sdk_stop_not_confirmed_restart_required");
      if (needsConfirmation || hadVideo) {
        // Reset the relay's own transport/queues before a fresh camera start; no cloud relogin.
        if (station.isConnected() || needsConfirmation) await this.disconnectStation(station, deadline);
        this.streamPending = false;
      }
    } catch (error) {
      this.retire("sdk_stop_not_confirmed_restart_required");
      if (error instanceof RelayError) throw error;
      throw new RelayError("sdk_stop_not_confirmed_restart_required");
    } finally {
      removeAcknowledgement();
      this.client.off("station livestream stop", onStop);
    }
  }
}
