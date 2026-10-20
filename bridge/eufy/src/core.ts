import { Console } from "node:console";
import { Writable } from "node:stream";
import { appendFileSync, closeSync, openSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

const STATUS_LOG_LIMIT = 256 * 1024;
let statusLog: { path: string; previous: string; bytes: number } | undefined;

export function enableStatusLog(privateDirectory: string): void {
  const path = join(privateDirectory, "relay-status.log");
  try {
    closeSync(openSync(path, "a", 0o600));
    statusLog = { path, previous: join(privateDirectory, "relay-status.previous.log"), bytes: statSync(path).size };
  } catch { throw new RelayError("private_status_log_not_writable"); }
}

export class RelayError extends Error {
  constructor(public readonly code: string) { super(code); }
}

export function errorCode(error: unknown): string {
  return error instanceof RelayError ? error.code : "internal_failure";
}

export function log(message: string): void {
  const line = `${new Date().toISOString()} ${message.length <= 4096 ? message : "status_message_exceeded_limit"}\n`;
  if (statusLog) {
    try {
      if (statusLog.bytes + Buffer.byteLength(line) > STATUS_LOG_LIMIT) {
        rmSync(statusLog.previous, { force: true });
        renameSync(statusLog.path, statusLog.previous);
        statusLog.bytes = 0;
      }
      appendFileSync(statusLog.path, line, { mode: 0o600 });
      statusLog.bytes += Buffer.byteLength(line);
    } catch {
      statusLog = undefined;
      try { process.stdout.write("Private relay status logging unavailable.\n"); } catch { /* Terminal may have closed. */ }
    }
  }
  try { process.stdout.write(line); } catch { /* Keep private diagnostics if the terminal has closed. */ }
}

export function silenceThirdPartyConsole(): void {
  const sink = new Writable({ write(_chunk, _encoding, done) { done(); } });
  globalThis.console = new Console({ stdout: sink, stderr: sink });
}

export function deadlineSignal(until: number, parent?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(Math.max(0, Math.ceil(until - Date.now())));
  return parent ? AbortSignal.any([timeout, parent]) : timeout;
}

export async function bounded<T>(work: Promise<T>, signal: AbortSignal, code: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const cleanup = () => signal.removeEventListener("abort", abort);
    const abort = () => { cleanup(); reject(new RelayError(code)); };
    work.then((value) => { cleanup(); resolve(value); }, (error: unknown) => { cleanup(); reject(error); });
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
}

export async function delay(ms: number, signal: AbortSignal): Promise<void> {
  await bounded(new Promise<void>((resolve) => {
    const timer = setTimeout(done, ms);
    function done() { signal.removeEventListener("abort", cancel); resolve(); }
    function cancel() { clearTimeout(timer); signal.removeEventListener("abort", cancel); resolve(); }
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) cancel();
  }), signal, "deadline_exceeded");
}

export type Kind = "ring" | "person";
export interface DoorCommand { id: string; camera: "top" | "bottom"; expiresAt: string }
export function validCommand(value: unknown): value is DoorCommand {
  if (!value || typeof value !== "object") return false;
  const command = value as Partial<DoorCommand>;
  return typeof command.id === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(command.id) &&
    (command.camera === "top" || command.camera === "bottom") &&
    typeof command.expiresAt === "string" && Number.isFinite(Date.parse(command.expiresAt));
}
export type DoorEvent = { eventId: string; occurredAt: string } &
  ({ kind: Kind } | { kind: "manual"; commandId: string });
export interface RemoteEvent { id: string; expiresAt: string }
