import { mkdir, chmod, open, readFile, rm, unlink } from "node:fs/promises";
import { join } from "node:path";
import type { EufySecurity } from "eufy-security-client";
import { FrameApi } from "./api.js";
import { readConfig } from "./config.js";
import { enableStatusLog, errorCode, log, RelayError, silenceThirdPartyConsole } from "./core.js";
import { checkFfmpeg } from "./media.js";
import { Relay } from "./relay.js";
import { pollCommands } from "./poll.js";
import { EufyDriver, initializeSdk, loginSdk } from "./sdk.js";

async function lock(path: string): Promise<() => Promise<void>> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const handle = await open(path, "wx", 0o600);
      await handle.writeFile(String(process.pid)); await handle.close();
      return () => unlink(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw new RelayError("private_state_not_writable");
      const pid = Number(await readFile(path, "utf8"));
      if (!Number.isSafeInteger(pid) || pid <= 0) throw new RelayError("invalid_relay_lock_remove_when_no_relay_is_running");
      try { process.kill(pid, 0); } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ESRCH") { await unlink(path); continue; }
      }
      throw new RelayError("another_relay_is_running");
    }
  }
  throw new RelayError("relay_lock_failed");
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--test-live" && arg !== "--help")) throw new RelayError("unknown_argument");
  if (args.includes("--help")) {
    process.stdout.write("Experimental Eufy T8213/HomeBase2 Windows relay (hardware-unverified).\n" +
      "npm start                 Wait for ring/person signals and tablet Top/Bottom requests.\n" +
      "npm start -- --test-live   Request one REAL silent live session as kind ring, then exit.\n" +
      "Configure .env first. No account connections are made by --help.\n");
    return;
  }
  if (Number(process.versions.node.split(".")[0]) < 24) throw new RelayError("Node_24_or_newer_required");
  silenceThirdPartyConsole();
  // A closed terminal must not turn a status write into an uncaught exception.
  process.stdout.on("error", () => {}); process.stderr.on("error", () => {});
  const config = readConfig();
  process.umask(0o077);
  await mkdir(config.stateDir, { recursive: true, mode: 0o700 });
  await chmod(config.stateDir, 0o700);
  const unlock = await lock(join(config.stateDir, "relay.lock"));
  let client: EufySecurity | undefined;
  let relay: Relay | undefined;
  const pollAbort = new AbortController();
  let polling: Promise<void> | undefined;
  let closing = false;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const close = async (code: number, reason: string): Promise<void> => {
    if (closing) return;
    closing = true;
    clearInterval(heartbeat);
    log(`Relay stopping: ${reason} (exit ${code}).`);
    pollAbort.abort();
    const watchdog = setTimeout(() => { log("Relay shutdown exceeded 10 seconds."); process.exit(code || 1); }, 10_000);
    try {
      await Promise.all([relay?.shutdown(), polling]);
      try { client?.close(); } catch { log("Cleanup: sdk_close_failed."); }
      await unlock().catch(() => {});
    } finally { clearTimeout(watchdog); process.exit(code); }
  };
  process.on("SIGINT", () => { void close(0, "signal_SIGINT"); });
  process.on("SIGTERM", () => { void close(0, "signal_SIGTERM"); });
  process.on("uncaughtException", () => { log("Fatal: internal_failure."); void close(1, "uncaught_exception"); });
  process.on("unhandledRejection", () => { log("Fatal: internal_failure."); void close(1, "unhandled_rejection"); });
  try {
    enableStatusLog(config.stateDir);
    process.on("exit", (code) => log(`Relay process exit: ${code}.`));
    log(`Relay started (PID ${process.pid}).`);
    await rm(config.tempDir, { recursive: true, force: true });
    await mkdir(config.tempDir, { mode: 0o700 });
    await checkFfmpeg(config.ffmpeg);
    log("Experimental Eufy live relay; T8213/HomeBase2 hardware is unverified. No audio or talkback.");
    client = await initializeSdk(config);
    client.on("connection error", () => log("Eufy connection error."));
    await loginSdk(client, config);
    if (closing) return;
    const driver = new EufyDriver(client, config.serial,
      (serial, state, kind) => { relay?.signal(serial, state, kind); }, () => { void close(1, "sdk_driver_retired"); });
    const api = new FrameApi(config);
    relay = new Relay(config, driver, api, undefined, () => { void close(1, "relay_cleanup_failed"); });
    heartbeat = setInterval(() => {
      const memory = process.memoryUsage();
      log(`Relay health: uptime=${Math.floor(process.uptime())}s; push=${client?.isPushConnected() ? "connected" : "disconnected"}; RSS=${Math.round(memory.rss / 1048576)}MB; heap=${Math.round(memory.heapUsed / 1048576)}MB; external=${Math.round(memory.external / 1048576)}MB.`);
    }, 300_000);
    heartbeat.unref();
    log(client.isPushConnected() ? "Waiting for a ring or person signal; push connected." :
      "Waiting for Eufy push connectivity; automatic alerts need push connected.");
    if (args.includes("--test-live")) {
      log("Manual hardware trial: requesting real live video and a Frame ring alert.");
      relay.signal(config.serial, true, "ring");
      const success = await relay.idle();
      await close(success ? 0 : 1, "live_trial_finished");
    } else {
      polling = pollCommands(api, relay, pollAbort.signal);
    }
  } catch (error) {
    log(`Fatal: ${errorCode(error)}.`);
    await close(1, "startup_failed");
  }
}

void main().catch((error: unknown) => { log(`Fatal: ${errorCode(error)}.`); process.exit(1); });
