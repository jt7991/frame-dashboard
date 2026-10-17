import type { FrameApi } from "./api.js";
import { deadlineSignal, delay, errorCode, log, type DoorCommand } from "./core.js";

export async function pollCommands(api: Pick<FrameApi, "pollCommand">,
  relay: { request(command: DoorCommand): boolean }, signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    const started = Date.now();
    try {
      const command = await api.pollCommand(deadlineSignal(started + 1800, signal));
      if (!signal.aborted && command) relay.request(command);
    } catch (error) {
      if (!signal.aborted) log(`Command poll: ${errorCode(error)}.`);
    }
    if (!signal.aborted) {
      try { await delay(Math.max(0, started + 2000 - Date.now()), signal); }
      catch (error) { if (!signal.aborted) throw error; }
    }
  }
}
