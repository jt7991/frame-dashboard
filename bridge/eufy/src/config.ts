import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { RelayError } from "./core.js";
import type { VideoCrop } from "./media.js";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
export interface Config {
  frameUrl: string; frameEmail: string; framePassword: string;
  eufyEmail: string; eufyPassword: string; serial: string; country: string;
  p2p: "local" | "quickest"; ffmpeg: string; videoCrop: VideoCrop; stateDir: string; tempDir: string;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const required = (key: string) => {
    const value = env[key];
    if (!value || !value.trim()) throw new RelayError(`missing_${key}`);
    return value;
  };
  let url: URL;
  try { url = new URL(required("FRAME_URL")); } catch { throw new RelayError("invalid_FRAME_URL"); }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) ||
      url.username || url.password || url.search || url.hash || !["", "/"].includes(url.pathname)) {
    throw new RelayError("FRAME_URL_requires_HTTPS_origin_or_loopback_HTTP");
  }
  const serial = required("EUFY_DEVICE_SERIAL").trim();
  if (!/^[A-Za-z0-9]{8,40}$/.test(serial)) throw new RelayError("invalid_EUFY_DEVICE_SERIAL");
  const country = (env.EUFY_COUNTRY || "US").toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) throw new RelayError("invalid_EUFY_COUNTRY");
  const p2p = env.EUFY_P2P || "quickest";
  if (p2p !== "local" && p2p !== "quickest") throw new RelayError("invalid_EUFY_P2P");
  const videoCrop = env.EUFY_VIDEO_CROP || "none";
  if (videoCrop !== "none" && videoCrop !== "top-half") throw new RelayError("invalid_EUFY_VIDEO_CROP");
  return {
    frameUrl: url.origin, frameEmail: required("FRAME_BRIDGE_EMAIL"), framePassword: required("FRAME_BRIDGE_PASSWORD"),
    eufyEmail: required("EUFY_EMAIL"), eufyPassword: required("EUFY_PASSWORD"), serial, country, p2p,
    ffmpeg: env.FFMPEG_PATH || "ffmpeg", videoCrop, stateDir: resolve(ROOT, ".state"), tempDir: resolve(ROOT, ".tmp"),
  };
}
