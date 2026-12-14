import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Media } from "../types.ts";
import { canonicalProvenance } from "./provenance.ts";

export type MediaType = "jpeg" | "png" | "webp";
export type Inspected = {
  type: MediaType;
  bytes: number;
  sha256: string; // fingerprint of the file exactly as received
  cleanedSha256: string; // fingerprint after hidden data is removed
  removed: string[];
  /** The copy with hidden data removed. Kept in memory only, for reading the words if asked. */
  cleaned: Uint8Array;
};

export const ALLOWED_MEDIA_REMOVED = [
  "Camera and location details (EXIF)",
  "Embedded XMP data",
  "Editing details (IPTC)",
  "Embedded comments",
  "Multi-picture data",
  "Vendor metadata",
  "Embedded text and comments",
  "Last-modified time",
  "Data added after the image",
] as const;

const TRAILER = "Data added after the image";

const ALLOWED_REMOVED_SET = new Set<string>(ALLOWED_MEDIA_REMOVED);

export function isAllowedRemovedLabel(label: string): boolean {
  return ALLOWED_REMOVED_SET.has(label);
}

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
  let sawSos = false;
  while (i + 2 <= b.length) {
    if (b[i] !== 0xff) throw new UploadError("That image file looks damaged.");
    const marker = b[i + 1];
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    // Standalone markers with no length bytes (TEM, RST0..RST7, SOI, EOI).
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      parts.push(b.slice(i, i + 2));
      i += 2;
      if (marker === 0xd9) break; // end of image: anything after it is dropped below
      continue;
    }
    if (i + 4 > b.length) throw new UploadError("That image file looks damaged.");
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) throw new UploadError("That image file looks damaged.");
    const seg = b.slice(i, i + 2 + len);
    const head = ascii(b, i + 4, Math.min(i + 10, b.length));
    if (marker === 0xe1) removed.add(head.toLowerCase().startsWith("exif") ? "Camera and location details (EXIF)" : "Embedded XMP data");
    else if (marker === 0xed) removed.add("Editing details (IPTC)");
    else if (marker === 0xfe) removed.add("Embedded comments");
    else if (marker === 0xe2 && head.startsWith("MPF")) removed.add("Multi-picture data");
    else if (marker >= 0xe3 && marker <= 0xef && marker !== 0xee) removed.add("Vendor metadata");
    else parts.push(seg);
    i += 2 + len;
    if (marker === 0xda) {
      // Start of scan: copy the compressed data up to the next real marker, so later segments
      // (progressive scans, comments, APPn) are still filtered. 0xFF00 is a stuffed byte and
      // 0xFFD0..D7 are restart markers inside the data.
      sawSos = true;
      let j = i;
      while (j + 1 < b.length && !(b[j] === 0xff && b[j + 1] !== 0x00 && b[j + 1] !== 0xff && (b[j + 1] < 0xd0 || b[j + 1] > 0xd7))) j++;
      if (j + 1 >= b.length) {
        parts.push(b.slice(i)); // no end marker: keep the truncated data as received
        i = b.length;
        break;
      }
      parts.push(b.slice(i, j));
      i = j;
    }
  }
  if (!sawSos) throw new UploadError("That image file looks damaged.");
  // Bytes after the end-of-image marker (appended second pictures with their own EXIF, vendor trailers).
  if (i < b.length) removed.add(TRAILER);
  return { out: concat(parts), removed };
}

/** Chunks needed to show the picture correctly. Every other chunk (text, EXIF, C2PA, vendor data) is dropped. */
const PNG_KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "cHRM", "gAMA", "iCCP", "sBIT", "sRGB", "cICP", "mDCV", "cLLI", "bKGD", "hIST", "pHYs", "sPLT", "acTL", "fcTL", "fdAT"]);

function stripPng(b: Uint8Array): { out: Uint8Array; removed: Set<string> } {
  const removed = new Set<string>();
  const parts: Uint8Array[] = [b.slice(0, 8)];
  let i = 8;
  let first = true;
  let sawEnd = false;
  while (i + 12 <= b.length) {
    const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const type = ascii(b, i + 4, i + 8);
    const end = i + 12 + len;
    if (end > b.length) throw new UploadError("That image file looks damaged.");
    if (first) {
      if (type !== "IHDR") throw new UploadError("That image file looks damaged.");
      first = false;
    }
    if (type === "eXIf") removed.add("Camera and location details (EXIF)");
    else if (type === "tEXt" || type === "zTXt" || type === "iTXt") removed.add("Embedded text and comments");
    else if (type === "tIME") removed.add("Last-modified time");
    else if (!PNG_KEEP.has(type)) removed.add("Vendor metadata");
    else parts.push(b.slice(i, end));
    i = end;
    if (type === "IEND") {
      sawEnd = true;
      break;
    }
  }
  if (!sawEnd) throw new UploadError("That image file looks damaged.");
  if (i < b.length) removed.add(TRAILER);
  return { out: concat(parts), removed };
}

/** WebP chunks needed to show the picture. EXIF, XMP and unknown chunks are dropped. */
const WEBP_KEEP = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF", "ICCP"]);

function stripWebp(b: Uint8Array): { out: Uint8Array; removed: Set<string> } {
  const removed = new Set<string>();
  const parts: Uint8Array[] = [];
  let vp8xIndex = -1;
  let i = 12;
  // Only chunks inside the RIFF container are read; anything after it is dropped.
  const riffEnd = Math.min(b.length, 8 + ((b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24)) >>> 0));
  while (i + 8 <= riffEnd) {
    const type = ascii(b, i, i + 4);
    const len = (b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)) >>> 0;
    const end = i + 8 + len + (len % 2);
    if (end > riffEnd + 1) throw new UploadError("That image file looks damaged.");
    if (type === "EXIF") removed.add("Camera and location details (EXIF)");
    else if (type === "XMP ") removed.add("Embedded XMP data");
    else if (!WEBP_KEEP.has(type)) removed.add("Vendor metadata");
    else {
      const chunk = new Uint8Array(b.slice(i, Math.min(end, riffEnd)));
      if (type === "VP8X" && chunk.length >= 18) vp8xIndex = parts.length;
      parts.push(chunk);
    }
    i = end;
  }
  if (parts.length === 0) throw new UploadError("That image file looks damaged.");
  if (Math.min(i, riffEnd) < b.length) removed.add(TRAILER);
  // Clear EXIF (bit 3 = 0x08) and XMP (bit 2 = 0x04) flags in VP8X so the cleaned WebP stays valid.
  if (vp8xIndex >= 0) {
    if (removed.has("Camera and location details (EXIF)")) parts[vp8xIndex][8] &= ~0x08;
    if (removed.has("Embedded XMP data")) parts[vp8xIndex][8] &= ~0x04;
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
  return { type, bytes: b.length, sha256: sha256Hex(b), cleanedSha256: sha256Hex(out), removed: [...removed], cleaned: out };
}

const RECEIPT_TTL_MS = 30 * 60 * 1000;
const g = globalThis as unknown as { __faktMediaKey?: Buffer };

/** Without MEDIA_RECEIPT_SECRET a random per-process key is used (receipts then work on one server only). */
function receiptKey(): Buffer {
  const configured = process.env.MEDIA_RECEIPT_SECRET?.trim();
  if (configured) {
    // A short secret can be guessed offline from one receipt, which would let anyone forge media claims.
    if (configured.length < 32) throw new Error("media_receipt_secret_too_short");
    return createHash("sha256").update(configured).digest();
  }
  g.__faktMediaKey ??= randomBytes(32);
  return g.__faktMediaKey;
}

function receiptPayload(media: Media, expiresAt: number): string {
  const provenance = media.provenance ? JSON.stringify(canonicalProvenance(media.provenance)) : "";
  const extracted = media.extracted ? `${media.extracted.kind}:${media.extracted.sha256}:${media.extracted.chars}` : "";
  return ["fakt-media-receipt-v1", media.type, media.sha256, media.cleanedSha256, media.removed.join("|"), provenance, String(media.durationSeconds ?? ""), extracted, String(expiresAt)].join("\n");
}

/** Signs inspected media metadata so POST /api/investigations can verify it came from POST /api/media. */
export function signMediaReceipt(media: Media, now = Date.now()): string {
  const expiresAt = now + RECEIPT_TTL_MS;
  const sig = createHmac("sha256", receiptKey()).update(receiptPayload(media, expiresAt)).digest("base64url");
  return `${expiresAt}.${sig}`;
}

/** Verifies an HMAC media receipt and rejects expired, malformed, or tampered media claims. */
export function verifyMediaReceipt(media: Media, receipt: string, now = Date.now()): boolean {
  if (!media.removed.every(isAllowedRemovedLabel)) return false;
  const parts = receipt.split(".");
  if (parts.length !== 2) return false;
  if (!/^\d{1,15}$/.test(parts[0]) || !/^[A-Za-z0-9_-]{43}$/.test(parts[1])) return false;
  const expiresAt = Number(parts[0]);
  if (!Number.isSafeInteger(expiresAt) || expiresAt < now || expiresAt > now + RECEIPT_TTL_MS + 60_000) return false;
  let expected: Buffer;
  try {
    expected = createHmac("sha256", receiptKey()).update(receiptPayload(media, expiresAt)).digest();
  } catch {
    return false; // misconfigured key: refuse every receipt
  }
  let actual: Buffer;
  try {
    actual = Buffer.from(parts[1], "base64url");
  } catch {
    return false;
  }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
