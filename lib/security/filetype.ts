import type { FileKind, FileType } from "../types.ts";
import { isOfficeZip } from "./zip.ts";

export const FILE_KIND: Record<FileType, FileKind> = {
  jpeg: "image",
  png: "image",
  webp: "image",
  mp4: "video",
  webm: "video",
  m4a: "audio",
  mp3: "audio",
  wav: "audio",
  ogg: "audio",
  flac: "audio",
  pdf: "document",
  office: "document",
};

/** Types the external image detector accepts. */
export const EXTERNAL_MIME: Partial<Record<FileType, string>> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

function ascii(b: Uint8Array, from: number, to: number): string {
  let s = "";
  for (let i = from; i < to && i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}

/** Identify a file by its first bytes. The name and the type the browser claims are never trusted. */
export function detectFile(b: Uint8Array): FileType | null {
  if (b.length < 4) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "png";
  const head4 = ascii(b, 0, 4);
  if (head4 === "RIFF" && b.length >= 12) {
    const form = ascii(b, 8, 12);
    if (form === "WEBP") return "webp";
    if (form === "WAVE") return "wav";
    return null;
  }
  if (head4 === "%PDF") return "pdf";
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return isOfficeZip(b) ? "office" : null;
  if (head4 === "OggS") return "ogg";
  if (head4 === "fLaC") return "flac";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  if (b.length >= 12 && ascii(b, 4, 8) === "ftyp") {
    const brand = ascii(b, 8, 12);
    return brand === "M4A " || brand === "M4B " || brand === "M4P " ? "m4a" : "mp4";
  }
  if (head4.startsWith("ID3")) return "mp3";
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0) return "mp3"; // MPEG audio frame sync
  return null;
}
