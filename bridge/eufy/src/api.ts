import { bounded, deadlineSignal, delay, RelayError, validCommand, type DoorCommand, type DoorEvent, type RemoteEvent } from "./core.js";

class HttpError extends RelayError {
  constructor(public readonly status: number) { super(`frame_HTTP_${status}`); }
}

export class FrameApi {
  private token = "";
  constructor(private readonly config: { frameUrl: string; frameEmail: string; framePassword: string },
    private readonly fetcher: typeof fetch = fetch) {}

  private async request(path: string, body: BodyInit, json: boolean, auth: boolean, signal: AbortSignal): Promise<unknown> {
    signal.throwIfAborted();
    const headers: Record<string, string> = {};
    if (json) headers["Content-Type"] = "application/json";
    if (auth) headers.Authorization = `Bearer ${this.token}`;
    const response = await this.fetcher(`${this.config.frameUrl}${path}`, {
      method: "POST", body, headers, redirect: "error", signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new HttpError(response.status);
    }
    const reader = response.body?.getReader();
    if (!reader) throw new RelayError("frame_invalid_response");
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 16_384) { await reader.cancel(); throw new RelayError("frame_response_too_large"); }
        chunks.push(value);
      }
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch (error) {
      if (error instanceof RelayError) throw error;
      throw new RelayError("frame_invalid_response");
    } finally { reader.releaseLock(); }
  }

  private async action(path: string, makeBody: () => BodyInit, json: boolean, signal: AbortSignal): Promise<unknown> {
    let refreshed = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      signal.throwIfAborted();
      const attemptSignal = deadlineSignal(Date.now() + 2500, signal);
      try {
        if (!this.token) {
          const result = await bounded(this.request("/api/collections/door_bridges/auth-with-password",
            JSON.stringify({ identity: this.config.frameEmail, password: this.config.framePassword }), true, false, attemptSignal),
            attemptSignal, "frame_network_timeout");
          if (!result || typeof result !== "object" || !("token" in result) || typeof result.token !== "string" || !result.token) {
            throw new RelayError("frame_invalid_auth_response");
          }
          this.token = result.token;
        }
        return await bounded(this.request(path, makeBody(), json, true, attemptSignal), attemptSignal, "frame_network_timeout");
      } catch (error) {
        if (signal.aborted) throw new RelayError("frame_deadline_exceeded");
        if (error instanceof HttpError) {
          if (error.status === 401 && !refreshed && this.token) {
            this.token = ""; refreshed = true;
          } else if (![408, 429, 500, 502, 503, 504].includes(error.status)) { throw error; }
        } else if (error instanceof RelayError && !attemptSignal.aborted) { throw error; }
        if (attempt === 2) throw new RelayError("frame_retry_exhausted");
        await delay(150 * (attempt + 1), signal);
      }
    }
    throw new RelayError("frame_retry_exhausted");
  }

  async createEvent(event: DoorEvent, signal: AbortSignal): Promise<RemoteEvent> {
    const result = await this.action("/api/frame/door-events", () => JSON.stringify(event), true, signal);
    if (!result || typeof result !== "object" || !("id" in result) || !("expiresAt" in result) ||
        typeof result.id !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(result.id) ||
        typeof result.expiresAt !== "string" || !Number.isFinite(Date.parse(result.expiresAt)) || Date.parse(result.expiresAt) <= Date.now()) {
      throw new RelayError("frame_invalid_event_response");
    }
    return { id: result.id, expiresAt: result.expiresAt };
  }

  async pollCommand(signal: AbortSignal): Promise<DoorCommand | null> {
    const result = await this.action("/api/frame/door-commands/poll", () => JSON.stringify({ version: 1 }), true, signal);
    if (!result || typeof result !== "object" || !("command" in result)) throw new RelayError("frame_invalid_command_response");
    if (result.command === null) return null;
    if (!validCommand(result.command)) throw new RelayError("frame_invalid_command_response");
    const { id, camera, expiresAt } = result.command;
    return Date.parse(expiresAt) > Date.now() ? { id, camera, expiresAt } : null;
  }

  async failCommand(id: string, signal: AbortSignal): Promise<void> {
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(id)) throw new RelayError("invalid_command_id");
    const result = await this.action(`/api/frame/door-commands/${encodeURIComponent(id)}/fail`, () => "{}", true, signal);
    if (!result || typeof result !== "object" || !("accepted" in result) || result.accepted !== true) {
      throw new RelayError("frame_invalid_fail_response");
    }
  }

  async upload(id: string, sequence: number, duration: number, video: Uint8Array, signal: AbortSignal): Promise<void> {
    if (!Number.isInteger(sequence) || sequence < 0 || sequence > 59 || !Number.isFinite(duration) || duration < 0.1 || duration > 6 ||
        video.length === 0 || video.length > 2_000_000) throw new RelayError("invalid_segment");
    await this.action(`/api/frame/door-stream/${encodeURIComponent(id)}/segments`, () => {
      const form = new FormData();
      form.set("sequence", String(sequence)); form.set("duration", String(duration));
      form.set("video", new Blob([new Uint8Array(video)], { type: "video/mp2t" }), `segment-${sequence}.ts`);
      return form;
    }, false, signal);
  }

  async stop(id: string, signal: AbortSignal): Promise<void> {
    await this.action(`/api/frame/door-stream/${encodeURIComponent(id)}/stop`, () => "{}", true, signal);
  }
}
