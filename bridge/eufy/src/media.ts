import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { Transform, type TransformCallback, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { join } from "node:path";
import { bounded, deadlineSignal, log, RelayError } from "./core.js";

export interface Segment { sequence: number; duration: number; filename: string }
export type VideoCrop = "none" | "top-half" | "bottom-half";

export function parsePlaylist(text: string): Segment[] {
  const lines = text.split("\n");
  lines.pop();
  if (lines[0]?.trim() !== "#EXTM3U") throw new RelayError("invalid_playlist");
  const segments: Segment[] = [];
  let duration: number | undefined;
  let expected = 0;
  for (const raw of lines.slice(1)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXT-X-MEDIA-SEQUENCE:")) {
      if (segments.length || duration !== undefined || !/^#EXT-X-MEDIA-SEQUENCE:\d+$/.test(line)) throw new RelayError("invalid_playlist");
      expected = Number(line.slice(22));
    } else if (line.startsWith("#EXTINF:")) {
      if (duration !== undefined || !/^#EXTINF:\d+(?:\.\d+)?,.*$/.test(line)) throw new RelayError("invalid_playlist");
      duration = Number(line.slice(8).split(",")[0]);
      if (!Number.isFinite(duration) || duration < 0.1 || duration > 6) throw new RelayError("invalid_segment_duration");
    } else if (!line.startsWith("#")) {
      const match = /^segment-(\d{3})\.ts$/.exec(line);
      const sequence = Number(match?.[1]);
      if (!match || duration === undefined || sequence !== expected || sequence > 59) throw new RelayError("invalid_playlist_sequence");
      segments.push({ sequence, duration, filename: line });
      expected++; duration = undefined;
    }
  }
  return segments;
}

function inputFormat(codec: number): "h264" | "hevc" {
  if (codec === 0) return "h264";
  if (codec === 1) return "hevc";
  throw new RelayError("unsupported_video_codec_requires_H264_or_H265");
}

export async function probeVideoCodec(video: Readable, reported: number, signal: AbortSignal): Promise<number> {
  inputFormat(reported);
  // The SDK can retain its default H.264 metadata for an HEVC event stream.
  // Inspect only the first NAL header and put every byte back before encoding.
  let inspect!: () => void;
  let ended!: () => void;
  let failed!: () => void;
  let prefix = Buffer.alloc(0), finished = false;
  const ready = new Promise<number>((resolve, reject) => {
    ended = failed = () => reject(new RelayError("video_header_unavailable"));
    inspect = () => {
      if (finished) return;
      while (prefix.length < 6) {
        const chunk = video.read(6 - prefix.length) as Buffer | null;
        if (!chunk) { if (video.readableEnded || video.destroyed) ended(); return; }
        prefix = Buffer.concat([prefix, chunk]);
      }
      finished = true;
      video.unshift(prefix);
      const offset = prefix.subarray(0, 3).equals(Buffer.from([0, 0, 1])) ? 3 :
        prefix.subarray(0, 4).equals(Buffer.from([0, 0, 0, 1])) ? 4 : -1;
      if (offset < 0 || prefix.length < offset + 2 || (prefix[offset]! & 0x80) !== 0) {
        reject(new RelayError("video_is_not_raw_Annex_B_H264_or_H265")); return;
      }
      const header = prefix[offset]!, second = prefix[offset + 1]!;
      const h264Type = header & 31, hevcType = (header >> 1) & 63;
      // Parameter-set signatures distinguish the formats; other NAL types retain SDK metadata.
      const actual = h264Type === 7 || h264Type === 8 ? 0 :
        hevcType >= 32 && hevcType <= 34 && (header & 1) === 0 && (second >> 3) === 0 && (second & 7) !== 0 ? 1 : reported;
      resolve(actual);
    };
    video.on("readable", inspect); video.on("end", ended); video.on("error", failed);
    inspect();
  });
  try {
    const actual = await bounded(ready, signal, "live_startup_exceeded_15_seconds");
    if (actual !== reported) log(`Camera codec metadata corrected from ${inputFormat(reported)} to ${inputFormat(actual)} using its Annex B parameter-set header.`);
    return actual;
  } finally {
    video.off("readable", inspect); video.off("end", ended); video.off("error", failed);
  }
}

export function ffmpegArgs(codec: number, fps: number, directory: string, crop: VideoCrop = "none"): string[] {
  const format = inputFormat(codec);
  if (crop !== "none" && crop !== "top-half" && crop !== "bottom-half") throw new RelayError("invalid_EUFY_VIDEO_CROP");
  const cropFilter = crop === "top-half" ? "crop=iw:trunc(ih/4)*2:0:0," :
    crop === "bottom-half" ? "crop=iw:trunc(ih/4)*2:0:ih-trunc(ih/4)*2," : "";
  if (!Number.isFinite(fps) || fps < 1 || fps > 60) throw new RelayError("invalid_video_framerate");
  return [
    "-hide_banner", "-loglevel", "error", "-nostdin", "-fflags", "+genpts", "-probesize", "65536", "-analyzeduration", "1000000",
    "-f", format, "-r", String(fps), "-i", "pipe:0", "-map", "0:v:0", "-an",
    "-vf", cropFilter + "scale=w='min(1280,iw)':h='min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,fps=15",
    "-c:v", "libx264", "-preset", "veryfast", "-tune", "zerolatency",
    "-profile:v", "baseline", "-level:v", "3.1", "-pix_fmt", "yuv420p",
    "-b:v", "1000k", "-maxrate", "1400k", "-bufsize", "2000k",
    "-g", "30", "-keyint_min", "30", "-sc_threshold", "0", "-force_key_frames", "expr:gte(t,n_forced*2)",
    "-t", "45", "-f", "hls", "-hls_segment_type", "mpegts", "-hls_time", "2", "-hls_list_size", "0",
    "-start_number", "0", "-hls_flags", "independent_segments+temp_file",
    "-hls_segment_filename", join(directory, "segment-%03d.ts"), join(directory, "playlist.m3u8"),
  ];
}

export class AnnexBGuard extends Transform {
  private prefix = Buffer.alloc(0);
  private verified = false;
  constructor(private readonly codec: number = 0) {
    super();
    inputFormat(codec);
  }
  private invalidStream(): RelayError {
    return new RelayError(this.codec === 0 ? "video_is_not_raw_Annex_B_H264" : "video_is_not_raw_Annex_B_H265");
  }
  override _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
    if (this.verified) { callback(null, chunk); return; }
    this.prefix = Buffer.concat([this.prefix, chunk]);
    if (this.prefix.length < (this.codec === 0 ? 5 : 6)) { callback(); return; }
    const offset = this.prefix.subarray(0, 3).equals(Buffer.from([0, 0, 1])) ? 3 :
      this.prefix.subarray(0, 4).equals(Buffer.from([0, 0, 0, 1])) ? 4 : -1;
    const header = offset < 0 ? 0 : this.prefix[offset]!;
    // HEVC has a two-byte NAL header: validate its type range and temporal_id_plus1.
    const validNal = this.codec === 0 ? (header & 31) >= 1 && (header & 31) <= 23 :
      ((header >> 1) & 63) <= 40 && (this.prefix[offset + 1]! & 7) !== 0;
    if (offset < 0 || (header & 0x80) !== 0 || !validNal) {
      callback(this.invalidStream()); return;
    }
    this.verified = true;
    callback(null, this.prefix); this.prefix = Buffer.alloc(0);
  }
  override _flush(callback: TransformCallback): void {
    callback(this.verified ? undefined : this.invalidStream());
  }
}

export class HlsEncoder {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly closed: Promise<void>;
  private stopping = false;
  private failure?: RelayError;
  ended = false;

  constructor(ffmpeg: string, directory: string, codec: number, fps: number, private readonly video: Readable, crop: VideoCrop = "none") {
    this.child = spawn(ffmpeg, ffmpegArgs(codec, fps, directory, crop), { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    this.child.stdout.resume();
    this.child.stderr.resume();
    this.closed = new Promise((resolve) => {
      this.child.on("error", () => { this.failure = new RelayError("ffmpeg_launch_failed"); });
      this.child.on("close", (code) => {
        this.ended = true;
        if (code !== 0 && !this.stopping) this.failure ??= new RelayError("ffmpeg_encode_failed");
        resolve();
      });
    });
    void pipeline(video, new AnnexBGuard(codec), this.child.stdin).catch((error: unknown) => {
      if (!this.stopping) this.failure = error instanceof RelayError ? error : new RelayError("video_pipe_failed");
    });
  }

  check(): void { if (this.failure) throw this.failure; }

  async stop(): Promise<void> {
    this.stopping = true;
    this.video.destroy(); this.child.stdin.destroy();
    if (!this.ended) this.child.kill("SIGKILL");
    await bounded(this.closed, deadlineSignal(Date.now() + 1500), "ffmpeg_stop_timeout");
  }
}

export async function checkFfmpeg(path: string): Promise<void> {
  const child = spawn(path, ["-hide_banner", "-encoders"], { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
  let text = "";
  child.stdout.on("data", (data: Buffer) => { if (text.length < 100_000) text += data.toString(); });
  const done = new Promise<void>((resolve, reject) => {
    child.on("error", () => reject(new RelayError("ffmpeg_launch_failed")));
    child.on("close", (code) => code === 0 && /\blibx264\b/.test(text) ? resolve() : reject(new RelayError("ffmpeg_requires_libx264")));
  });
  try { await bounded(done, deadlineSignal(Date.now() + 5000), "ffmpeg_check_timeout"); }
  finally { child.kill("SIGKILL"); }
}
