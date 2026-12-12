import { sha256Hex, UploadError } from "./upload.ts";

/**
 * Short recordings (voice notes, clips). Identified by content, never by name or the browser's type.
 * Only the container's length field is read; the audio and video are never decoded, analysed,
 * stored or shown. The file is discarded after it is fingerprinted.
 */
export type RecordingType = "mp4" | "webm" | "ogg" | "wav";

export type InspectedRecording = {
  type: RecordingType;
  bytes: number;
  sha256: string;
  /** Same as sha256: nothing is removed from a recording, because it is never kept. */
  cleanedSha256: string;
  removed: string[];
  durationSeconds: number;
};

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, Math.min(to, b.length)));
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** ISO-BMFF brands that are still images (HEIC, AVIF), not recordings. */
const IMAGE_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1", "avif", "avis"]);

export function detectRecording(b: Uint8Array): RecordingType | null {
  if (b.length >= 12 && ascii(b, 4, 8) === "ftyp") return IMAGE_BRANDS.has(ascii(b, 8, 12)) ? null : "mp4";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WAVE") return "wav";
  if (b.length >= 4 && ascii(b, 0, 4) === "OggS") return "ogg";
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  return null;
}

// ---- MP4 / MOV / M4A: moov > mvhd holds timescale and duration ----

function findBox(b: Uint8Array, start: number, end: number, type: string): [number, number] | undefined {
  const dv = view(b);
  let i = start;
  while (i + 8 <= end) {
    let size = dv.getUint32(i);
    let header = 8;
    if (size === 1) {
      if (i + 16 > end) return undefined;
      const big = dv.getBigUint64(i + 8);
      if (big > BigInt(end - i)) return undefined;
      size = Number(big);
      header = 16;
    } else if (size === 0) {
      size = end - i;
    }
    if (size < header || i + size > end) return undefined;
    if (ascii(b, i + 4, i + 8) === type) return [i + header, i + size];
    i += size;
  }
  return undefined;
}

function mp4Duration(b: Uint8Array): number | undefined {
  const moov = findBox(b, 0, b.length, "moov");
  if (!moov) return undefined;
  const mvhd = findBox(b, moov[0], moov[1], "mvhd");
  if (!mvhd) return undefined;
  const [s, e] = mvhd;
  const dv = view(b);
  const version = b[s];
  if (version === 0 && s + 20 <= e) {
    const scale = dv.getUint32(s + 12);
    return scale ? dv.getUint32(s + 16) / scale : undefined;
  }
  if (version === 1 && s + 32 <= e) {
    const scale = dv.getUint32(s + 20);
    return scale ? Number(dv.getBigUint64(s + 24)) / scale : undefined;
  }
  return undefined;
}

// ---- WAV: data size / byte rate ----

function wavDuration(b: Uint8Array): number | undefined {
  const dv = view(b);
  let byteRate = 0;
  let i = 12;
  while (i + 8 <= b.length) {
    const id = ascii(b, i, i + 4);
    const size = dv.getUint32(i + 4, true);
    const body = i + 8;
    if (id === "fmt " && size >= 12 && body + 12 <= b.length) byteRate = dv.getUint32(body + 8, true);
    if (id === "data") {
      const available = Math.min(size, b.length - body);
      return byteRate && available > 0 ? available / byteRate : undefined;
    }
    i = body + size + (size % 2);
  }
  return undefined;
}

// ---- OGG (Opus or Vorbis): granule position of the last page / sample rate ----

function oggDuration(b: Uint8Array): number | undefined {
  if (b.length < 28) return undefined;
  const dv = view(b);
  const segments = b[26];
  const first = 27 + segments;
  if (first + 19 > b.length) return undefined;
  let rate = 0;
  let preSkip = 0;
  if (ascii(b, first, first + 8) === "OpusHead") {
    rate = 48000; // Opus granule positions always count 48 kHz samples
    preSkip = dv.getUint16(first + 10, true);
  } else if (b[first] === 1 && ascii(b, first + 1, first + 7) === "vorbis") {
    rate = dv.getUint32(first + 12, true);
  }
  if (!rate) return undefined;
  for (let i = b.length - 14; i > 0; i--) {
    if (b[i] !== 0x4f || ascii(b, i, i + 4) !== "OggS") continue;
    const granule = dv.getBigInt64(i + 6, true);
    if (granule < 0n) continue; // -1 means "no packet ends on this page"
    const samples = Number(granule) - preSkip;
    return samples > 0 ? samples / rate : undefined;
  }
  return undefined;
}

// ---- WebM / Matroska: Segment > Info > Duration x TimecodeScale ----

/** Reads an EBML variable-length integer. Returns [value, length]; value is -1 for "unknown size". */
function vint(b: Uint8Array, i: number, keepMarker: boolean): [number, number] | undefined {
  if (i >= b.length || b[i] === 0) return undefined;
  const len = Math.clz32(b[i]) - 23;
  if (len > 8 || i + len > b.length) return undefined;
  let v = keepMarker ? b[i] : b[i] & (0xff >> len);
  let allOnes = v === (0xff >> len);
  for (let k = 1; k < len; k++) {
    v = v * 256 + b[i + k];
    if (b[i + k] !== 0xff) allOnes = false;
  }
  return [!keepMarker && allOnes ? -1 : v, len];
}

function ebmlChildren(b: Uint8Array, start: number, end: number, visit: (id: number, s: number, e: number) => boolean | void) {
  let i = start;
  while (i < end) {
    const id = vint(b, i, true);
    if (!id) return;
    const size = vint(b, i + id[1], false);
    if (!size) return;
    const s = i + id[1] + size[1];
    const e = size[0] < 0 ? end : s + size[0];
    if (e > end || s > end) return;
    if (visit(id[0], s, e) === false) return;
    i = e;
  }
}

function webmDuration(b: Uint8Array): number | undefined {
  const dv = view(b);
  let docOk = false;
  let duration: number | undefined;
  let scale = 1_000_000;
  ebmlChildren(b, 0, b.length, (id, s, e) => {
    if (id === 0x1a45dfa3) {
      ebmlChildren(b, s, e, (cid, cs, ce) => {
        if (cid === 0x4282) docOk = ["webm", "matroska"].includes(ascii(b, cs, ce));
      });
      return;
    }
    if (id !== 0x18538067 || !docOk) return false;
    ebmlChildren(b, s, e, (sid, ss, se) => {
      if (sid === 0x1f43b675) return false; // first Cluster: Info always comes before it
      if (sid !== 0x1549a966) return;
      ebmlChildren(b, ss, se, (iid, is, ie) => {
        if (iid === 0x2ad7b1 && ie - is >= 1 && ie - is <= 6) {
          let v = 0;
          for (let k = is; k < ie; k++) v = v * 256 + b[k];
          if (v > 0) scale = v;
        }
        if (iid === 0x4489) duration = ie - is === 8 ? dv.getFloat64(is) : ie - is === 4 ? dv.getFloat32(is) : undefined;
      });
      return false;
    });
    return false;
  });
  return duration !== undefined && duration > 0 ? (duration * scale) / 1e9 : undefined;
}

/** Length in seconds from the container header, or undefined if it cannot be read. */
export function recordingDuration(b: Uint8Array, type: RecordingType): number | undefined {
  try {
    const d = type === "mp4" ? mp4Duration(b) : type === "wav" ? wavDuration(b) : type === "ogg" ? oggDuration(b) : webmDuration(b);
    return d !== undefined && Number.isFinite(d) && d > 0 ? d : undefined;
  } catch {
    return undefined;
  }
}

const minutes = (s: number) => (s % 60 === 0 ? `${s / 60} minutes` : `${s} seconds`);

/** Validates a short recording and returns only its fingerprint and length. */
export function inspectRecording(b: Uint8Array, maxBytes: number, maxSeconds: number): InspectedRecording {
  if (b.length === 0) throw new UploadError("That file is empty.");
  if (b.length > maxBytes) throw new UploadError(`That recording is too large. The limit is ${Math.floor(maxBytes / 1024 / 1024)} MB.`);
  const type = detectRecording(b);
  if (!type) throw new UploadError("Only MP4, MOV, M4A, WebM, OGG (voice notes) and WAV recordings can be added.");
  const d = recordingDuration(b, type);
  if (d === undefined) throw new UploadError("We could not read how long this recording is, so we cannot accept it. Try saving it again or use a different file.");
  if (d > maxSeconds) throw new UploadError(`That recording is too long. The limit is ${minutes(maxSeconds)}.`);
  const sha256 = sha256Hex(b);
  return { type, bytes: b.length, sha256, cleanedSha256: sha256, removed: [], durationSeconds: Math.max(1, Math.ceil(d)) };
}
