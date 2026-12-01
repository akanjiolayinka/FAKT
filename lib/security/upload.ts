import { createHash } from "node:crypto";

export type MediaType = "jpeg" | "png" | "webp";
export type Inspected = {
  type: MediaType;
  bytes: number;
  sha256: string; // fingerprint of the file exactly as received
  cleanedSha256: string; // fingerprint after hidden data is removed
  removed: string[];
};

export class UploadError extends Error {}

export const sha256Hex = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/** Identify by content, never by file name or the type the browser claims. */
export function detectType(b: Uint8Array): MediaType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "png";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "webp";
  return null;
}

function ascii(b: Uint8Array, from: number, to: number) {
  return String.fromCharCode(...b.slice(from, to));
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function stripJpeg(b: Uint8Array): { out: Uint8Array; removed: Set<string> } {
  const removed = new Set<string>();
  const parts: Uint8Array[] = [b.slice(0, 2)];
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) throw new UploadError("That image file looks damaged.");
    const marker = b[i + 1];
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    if (marker === 0xda) {
      parts.push(b.slice(i)); // start of scan: the rest is image data
      i = b.length;
      break;
    }
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) throw new UploadError("That image file looks damaged.");
    const seg = b.slice(i, i + 2 + len);
    const head = ascii(b, i + 4, Math.min(i + 10, b.length));
    if (marker === 0xe1) removed.add(head.startsWith("Exif") ? "Camera and location details (EXIF)" : "Embedded XMP data");
    else if (marker === 0xed) removed.add("Editing details (IPTC)");
    else if (marker === 0xfe) removed.add("Embedded comments");
    else if (marker === 0xe2 && head.startsWith("MPF")) removed.add("Multi-picture data");
    else parts.push(seg);
    i += 2 + len;
  }
  return { out: concat(parts), removed };
}

function stripPng(b: Uint8Array): { out: Uint8Array; removed: Set<string> } {
  const removed = new Set<string>();
  const parts: Uint8Array[] = [b.slice(0, 8)];
  let i = 8;
  while (i + 12 <= b.length) {
    const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const type = ascii(b, i + 4, i + 8);
    const end = i + 12 + len;
    if (end > b.length) throw new UploadError("That image file looks damaged.");
    if (type === "eXIf") removed.add("Camera and location details (EXIF)");
    else if (type === "tEXt" || type === "zTXt" || type === "iTXt") removed.add("Embedded text and comments");
    else if (type === "tIME") removed.add("Last-modified time");
    else parts.push(b.slice(i, end));
    i = end;
    if (type === "IEND") break;
  }
  return { out: concat(parts), removed };
}

function stripWebp(b: Uint8Array): { out: Uint8Array; removed: Set<string> } {
  const removed = new Set<string>();
  const parts: Uint8Array[] = [];
  let i = 12;
  while (i + 8 <= b.length) {
    const type = ascii(b, i, i + 4);
    const len = (b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)) >>> 0;
    const end = i + 8 + len + (len % 2);
    if (end > b.length + 1) throw new UploadError("That image file looks damaged.");
    if (type === "EXIF") removed.add("Camera and location details (EXIF)");
    else if (type === "XMP ") removed.add("Embedded XMP data");
    else parts.push(b.slice(i, Math.min(end, b.length)));
    i = end;
  }
  const body = concat(parts);
  const header = new Uint8Array(12);
  header.set(b.slice(0, 12));
  const size = body.length + 4;
  header[4] = size & 255;
  header[5] = (size >> 8) & 255;
  header[6] = (size >> 16) & 255;
  header[7] = (size >>> 24) & 255;
  return { out: concat([header, body]), removed };
}

export function stripMetadata(b: Uint8Array, type: MediaType) {
  return type === "jpeg" ? stripJpeg(b) : type === "png" ? stripPng(b) : stripWebp(b);
}

/** Validates a screenshot or photo. The file itself is never stored; only its fingerprints are kept. */
export function inspectImage(b: Uint8Array, maxBytes: number): Inspected {
  if (b.length === 0) throw new UploadError("That file is empty.");
  if (b.length > maxBytes) throw new UploadError(`That image is too large. The limit is ${Math.floor(maxBytes / 1024 / 1024)} MB.`);
  const type = detectType(b);
  if (!type) throw new UploadError("Only JPEG, PNG and WebP images can be added.");
  const { out, removed } = stripMetadata(b, type);
  return { type, bytes: b.length, sha256: sha256Hex(b), cleanedSha256: sha256Hex(out), removed: [...removed] };
}
