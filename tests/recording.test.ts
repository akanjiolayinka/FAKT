import { test, expect } from "bun:test";
import { detectRecording, inspectRecording, recordingDuration } from "../lib/security/recording.ts";
import { signMediaReceipt, verifyMediaReceipt, UploadError } from "../lib/security/upload.ts";

// Synthetic containers built byte by byte. No real recordings are used.

const u32be = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u32le = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const u16le = (n: number) => [n & 255, (n >>> 8) & 255];
const str = (s: string) => [...s].map((c) => c.charCodeAt(0));
const bytes = (...parts: number[][]) => new Uint8Array(parts.flat());

function box(type: string, ...body: number[][]): number[] {
  const inner = body.flat();
  return [...u32be(8 + inner.length), ...str(type), ...inner];
}

function mp4(seconds: number, opts: { brand?: string; moov?: boolean; v1?: boolean } = {}) {
  const ftyp = box("ftyp", str(opts.brand ?? "isom"), u32be(0), str("isom"));
  const timescale = 1000;
  const mvhd = opts.v1
    ? box("mvhd", [1, 0, 0, 0], new Array(16).fill(0), u32be(timescale), u32be(0), u32be(seconds * timescale), new Array(80).fill(0))
    : box("mvhd", [0, 0, 0, 0], new Array(8).fill(0), u32be(timescale), u32be(seconds * timescale), new Array(80).fill(0));
  const mdat = box("mdat", new Array(32).fill(7));
  return opts.moov === false ? bytes(ftyp, mdat) : bytes(ftyp, mdat, box("moov", mvhd));
}

function wav(seconds: number) {
  const rate = 8000; // 8-bit mono: byteRate == sampleRate
  const data = new Array(rate * seconds).fill(128);
  const fmt = [...str("fmt "), ...u32le(16), ...u16le(1), ...u16le(1), ...u32le(rate), ...u32le(rate), ...u16le(1), ...u16le(8)];
  const dataChunk = [...str("data"), ...u32le(data.length), ...data];
  return bytes(str("RIFF"), u32le(4 + fmt.length + dataChunk.length), str("WAVE"), fmt, dataChunk);
}

function oggPage(granule: bigint, packet: number[], headerType = 0) {
  const g = new Array(8).fill(0).map((_, i) => Number((granule >> BigInt(8 * i)) & 255n));
  return [...str("OggS"), 0, headerType, ...g, ...u32le(1), ...u32le(0), ...u32le(0), 1, packet.length, ...packet];
}

function opus(seconds: number) {
  const preSkip = 312;
  const head = [...str("OpusHead"), 1, 1, ...u16le(preSkip), ...u32le(48000), 0, 0, 0];
  return bytes(oggPage(0n, head, 2), oggPage(BigInt(48000 * seconds + preSkip), [1, 2, 3], 4));
}

function ebml(id: number[], body: number[]): number[] {
  if (body.length > 126) throw new Error("fixture too big");
  return [...id, 0x80 | body.length, ...body];
}

function webm(seconds?: number) {
  const header = ebml([0x1a, 0x45, 0xdf, 0xa3], ebml([0x42, 0x82], str("webm")));
  const f64 = new Uint8Array(new Float64Array([0]).buffer);
  if (seconds !== undefined) new DataView(f64.buffer).setFloat64(0, seconds * 1000);
  const info = ebml([0x15, 0x49, 0xa9, 0x66], [
    ...ebml([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40]), // TimecodeScale 1,000,000 ns
    ...(seconds !== undefined ? ebml([0x44, 0x89], [...f64]) : []),
  ]);
  const unknownSize = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
  return bytes(header, [0x18, 0x53, 0x80, 0x67], unknownSize, info, ebml([0x1f, 0x43, 0xb6, 0x75], [0xe7, 0x81, 0x00]));
}

const MB = 1024 * 1024;

test("identifies recordings by content", () => {
  expect(detectRecording(mp4(5))).toBe("mp4");
  expect(detectRecording(wav(1))).toBe("wav");
  expect(detectRecording(opus(1))).toBe("ogg");
  expect(detectRecording(webm(1))).toBe("webm");
  expect(detectRecording(mp4(5, { brand: "heic" }))).toBeNull(); // HEIC photos share the ftyp box
  expect(detectRecording(bytes(str("ID3"), [4, 0, 0, 0, 0, 0, 0]))).toBeNull(); // MP3 is not accepted
  expect(detectRecording(bytes(str("RIFF"), u32le(4), str("WEBP")))).toBeNull();
});

test("reads the length of each container", () => {
  expect(recordingDuration(mp4(5), "mp4")).toBe(5);
  expect(recordingDuration(mp4(7, { v1: true }), "mp4")).toBe(7);
  expect(recordingDuration(wav(2), "wav")).toBe(2);
  expect(recordingDuration(opus(3), "ogg")).toBe(3);
  expect(recordingDuration(webm(4), "webm")).toBe(4);
  expect(recordingDuration(webm(), "webm")).toBeUndefined();
  expect(recordingDuration(mp4(5, { moov: false }), "mp4")).toBeUndefined();
});

test("inspect fingerprints a short recording and claims no cleaning", () => {
  const r = inspectRecording(opus(3), 25 * MB, 180);
  expect(r.type).toBe("ogg");
  expect(r.durationSeconds).toBe(3);
  expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(r.cleanedSha256).toBe(r.sha256);
  expect(r.removed).toEqual([]);
});

test("rejects long, unknown-length, oversized, empty and unsupported recordings", () => {
  const msg = (f: () => unknown) => {
    try {
      f();
    } catch (e) {
      expect(e).toBeInstanceOf(UploadError);
      return (e as Error).message;
    }
    throw new Error("expected rejection");
  };
  expect(msg(() => inspectRecording(mp4(181), 25 * MB, 180))).toContain("3 minutes");
  expect(msg(() => inspectRecording(webm(), 25 * MB, 180))).toContain("how long");
  expect(msg(() => inspectRecording(mp4(5), 100, 180))).toContain("too large");
  expect(msg(() => inspectRecording(new Uint8Array(0), 25 * MB, 180))).toContain("empty");
  expect(msg(() => inspectRecording(bytes(str("ID3"), [4, 0, 0, 0, 0, 0, 0]), 25 * MB, 180))).toContain("MP4");
});

test("damaged containers never crash or loop", () => {
  const bad = [
    bytes(str("\0\0\0\0ftypisom"), [0, 0, 0, 1]), // zero-size box
    bytes(u32be(12), str("ftyp"), str("isom"), u32be(4), str("moov")), // box smaller than its header
    bytes(str("RIFF"), u32le(4), str("WAVE"), str("data"), u32le(0xffffffff)),
    bytes(str("OggS"), [0, 2]),
    bytes([0x1a, 0x45, 0xdf, 0xa3, 0x00]),
  ];
  for (const b of bad) {
    const t = detectRecording(b);
    if (t) expect(recordingDuration(b, t)).toBeUndefined();
  }
});

test("receipts cover the recording length", () => {
  const r = inspectRecording(mp4(5), 25 * MB, 180);
  const media = { type: r.type, sha256: r.sha256, cleanedSha256: r.cleanedSha256, removed: r.removed, durationSeconds: r.durationSeconds };
  const receipt = signMediaReceipt(media);
  expect(verifyMediaReceipt(media, receipt)).toBe(true);
  expect(verifyMediaReceipt({ ...media, durationSeconds: 4 }, receipt)).toBe(false);
  expect(verifyMediaReceipt({ ...media, type: "wav" }, receipt)).toBe(false);
});
