import { Console } from "node:console";
import { Writable } from "node:stream";

export class RelayError extends Error {
  constructor(public readonly code: string) { super(code); }
}

export function errorCode(error: unknown): string {
  return error instanceof RelayError ? error.code : "internal_failure";
}

export function log(message: string): void {
  process.stdout.write(`${new Date().toISOString()} ${message}\n`);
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
