import { afterEach, expect, test } from "bun:test";
import { inspectImage, signMediaReceipt, stripMetadata, verifyMediaReceipt } from "../lib/security/upload.ts";
import { OpenAiCompatibleTranscriber } from "../lib/providers/transcribe.ts";
import { POST as uploadMediaRoute } from "../app/api/media/route.ts";
import type { Media } from "../lib/types.ts";

const realFetch = globalThis.fetch;
const savedEnv = { ...process.env };
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const k of Object.keys(process.env)) if (!(k in savedEnv)) delete process.env[k];
  Object.assign(process.env, savedEnv);
});

const bytes = (s: string) => [...s].map((c) => c.charCodeAt(0));
const has = (b: Uint8Array, s: string) => Buffer.from(b).toString("latin1").includes(s);

// ---- JPEG ----

const SOI = [0xff, 0xd8];
const EOI = [0xff, 0xd9];
const seg = (marker: number, data: number[]) => [0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 255, ...data];
const exifSeg = seg(0xe1, [...bytes("Exif\0\0"), ...bytes("GPS-SECRET")]);

test("JPEG: a second picture appended after the end marker (with its own GPS) is dropped", () => {
  const first = [...SOI, ...seg(0xdb, [1, 2]), ...seg(0xda, [1]), 0x11, 0x22, ...EOI];
  const appended = [...SOI, ...exifSeg, ...seg(0xda, [1]), 0x33, ...EOI];
  const src = new Uint8Array([...first, ...appended]);
  const { out, removed } = stripMetadata(src, "jpeg");
  expect(has(out, "GPS-SECRET")).toBe(false);
  expect(removed.has("Data added after the image")).toBe(true);
  expect([...out]).toEqual(first);
});

test("JPEG: comments and EXIF between progressive scans are removed; stuffed bytes and restart markers are kept", () => {
  const scan1 = [...seg(0xda, [1]), 0x10, 0xff, 0x00, 0x20, 0xff, 0xd0, 0x30];
  const between = [...seg(0xfe, bytes("hidden comment")), ...exifSeg, ...seg(0xc4, [9])];
  const scan2 = [...seg(0xda, [2]), 0x40, ...EOI];
  const src = new Uint8Array([...SOI, ...seg(0xdb, [1]), ...scan1, ...between, ...scan2]);
  const { out, removed } = stripMetadata(src, "jpeg");
  expect(has(out, "hidden comment")).toBe(false);
  expect(has(out, "GPS-SECRET")).toBe(false);
  expect(removed.has("Embedded comments")).toBe(true);
  expect(removed.has("Camera and location details (EXIF)")).toBe(true);
  expect([...out]).toEqual([...SOI, ...seg(0xdb, [1]), ...scan1, ...seg(0xc4, [9]), ...scan2]);
});

test("JPEG: a truncated scan with no end marker is kept as received, and a huge file of 0xFF bytes terminates", () => {
  const src = new Uint8Array([...SOI, ...seg(0xda, [1]), 1, 2, 3]);
  expect([...stripMetadata(src, "jpeg").out]).toEqual([...src]);
  const ff = new Uint8Array(2_000_000).fill(0xff);
  ff[1] = 0xd8;
  expect(() => stripMetadata(ff, "jpeg")).toThrow();
});

// ---- PNG ----

function pngChunk(type: string, data: number[]) {
  const len = data.length;
  return [len >>> 24, (len >> 16) & 255, (len >> 8) & 255, len & 255, ...bytes(type), ...data, 0, 0, 0, 0];
}
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

test("PNG: C2PA (caBX) and unknown vendor chunks are removed, colour profile kept, data after IEND dropped", () => {
  const ihdr = pngChunk("IHDR", new Array(13).fill(0));
  const iccp = pngChunk("iCCP", bytes("p\0\0x"));
  const idat = pngChunk("IDAT", [1, 2, 3]);
  const iend = pngChunk("IEND", []);
  const src = new Uint8Array([
    ...PNG_SIG, ...ihdr, ...iccp, ...pngChunk("caBX", bytes("c2pa GPS-SECRET")), ...pngChunk("prVt", bytes("GPS-SECRET")),
    ...idat, ...iend, ...bytes("GPS-SECRET trailer"),
  ]);
  const { out, removed } = stripMetadata(src, "png");
  expect(has(out, "GPS-SECRET")).toBe(false);
  expect(removed.has("Vendor metadata")).toBe(true);
  expect(removed.has("Data added after the image")).toBe(true);
  expect([...out]).toEqual([...PNG_SIG, ...ihdr, ...iccp, ...idat, ...iend]);
});

test("PNG: a chunk length near 4 GB is refused, not trusted", () => {
  const src = new Uint8Array([...PNG_SIG, 0xff, 0xff, 0xff, 0xf0, ...bytes("IHDR"), 0, 0, 0, 0]);
  expect(() => stripMetadata(src, "png")).toThrow();
});

// ---- WebP ----

function webpChunk(fourcc: string, data: number[]) {
  const len = data.length;
  return [...bytes(fourcc), len & 255, (len >> 8) & 255, (len >> 16) & 255, (len >>> 24) & 255, ...data, ...(len % 2 ? [0] : [])];
}
function webp(body: number[], extra: number[] = []) {
  const size = body.length + 4;
  return new Uint8Array([...bytes("RIFF"), size & 255, (size >> 8) & 255, (size >> 16) & 255, size >>> 24, ...bytes("WEBP"), ...body, ...extra]);
}

test("WebP: unknown chunks and bytes after the RIFF container are removed", () => {
  const vp8 = webpChunk("VP8 ", [1, 2, 3, 4]);
  const src = webp([...vp8, ...webpChunk("GPSx", bytes("GPS-SECRET"))], webpChunk("EXIF", bytes("GPS-SECRET")));
  const { out, removed } = stripMetadata(src, "webp");
  expect(has(out, "GPS-SECRET")).toBe(false);
  expect(removed.has("Vendor metadata")).toBe(true);
  expect(removed.has("Data added after the image")).toBe(true);
  expect([...out]).toEqual([...webp(vp8)]);
});

test("inspectImage fingerprints the original and the cleaned copy separately", () => {
  const src = new Uint8Array([...SOI, ...exifSeg, ...seg(0xda, [1]), 7, ...EOI]);
  const r = inspectImage(src, 1024);
  expect(r.sha256).not.toBe(r.cleanedSha256);
  expect(has(r.cleaned, "GPS-SECRET")).toBe(false);
});

// ---- Receipts ----

const media: Media = { type: "png", sha256: "a".repeat(64), cleanedSha256: "b".repeat(64), removed: ["Data added after the image"] };

test("receipts fail closed with a short secret, and are bound to the configured secret", () => {
  process.env.MEDIA_RECEIPT_SECRET = "short";
  expect(() => signMediaReceipt(media, 1000)).toThrow();
  process.env.MEDIA_RECEIPT_SECRET = "x".repeat(40);
  const receipt = signMediaReceipt(media, 1000);
  expect(verifyMediaReceipt(media, receipt, 2000)).toBe(true);
  process.env.MEDIA_RECEIPT_SECRET = "short";
  expect(verifyMediaReceipt(media, receipt, 2000)).toBe(false);
  process.env.MEDIA_RECEIPT_SECRET = "y".repeat(40);
  expect(verifyMediaReceipt(media, receipt, 2000)).toBe(false);
});

test("malformed receipts are refused before any comparison", () => {
  process.env.MEDIA_RECEIPT_SECRET = "x".repeat(40);
  const receipt = signMediaReceipt(media, 1000);
  const [exp, sig] = receipt.split(".");
  for (const bad of [`${exp}.${sig}=`, `${exp}.${sig}A`, ` ${exp}.${sig}`, `1e15.${sig}`, `${exp}.${sig}.x`, `${exp}.`, ""]) {
    expect(verifyMediaReceipt(media, bad, 2000)).toBe(false);
  }
});

// ---- Transcription length check ----

function wav(seconds: number): Uint8Array {
  const rate = 8000;
  const n = rate * seconds;
  const b = Buffer.alloc(44 + n, 128);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(n, 40);
  return new Uint8Array(b);
}

test("whisper transcription asks for the decoded length; other models keep plain json", async () => {
  const formats: string[] = [];
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    formats.push(String((init.body as FormData).get("response_format")));
    return Response.json({ text: "hi", duration: 12.5 });
  }) as typeof fetch;
  expect(await new OpenAiCompatibleTranscriber("https://x/v1", "k", "whisper-large-v3-turbo").transcribe(wav(1), "wav")).toEqual({ text: "hi", seconds: 12.5 });
  await new OpenAiCompatibleTranscriber("https://x/v1", "k", "other-stt").transcribe(wav(1), "wav");
  expect(formats).toEqual(["verbose_json", "json"]);
});

test("a recording whose header claims a shorter length than the provider heard is refused", async () => {
  Object.assign(process.env, {
    PROVIDER_MODE: "live",
    TRANSCRIBE_MODEL: "whisper-large-v3-turbo",
    TRANSCRIBE_BASE_URL: "https://stt.example/v1",
    TRANSCRIBE_API_KEY: "test-key-not-real",
  });
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    return Response.json({ text: "lots of words", duration: 3000 });
  }) as unknown as typeof fetch;
  const res = await uploadMediaRoute(
    new Request("https://fakt.example/api/media?text=1", {
      method: "POST",
      headers: { origin: "https://fakt.example", host: "fakt.example", "x-forwarded-for": `sec-${Math.random()}` },
      body: wav(2) as Uint8Array<ArrayBuffer>,
    }),
  );
  expect(calls).toBe(1);
  expect(res.status).toBe(400);
  const body = (await res.json()) as { error: string; words?: unknown };
  expect(body.words).toBeUndefined();
  expect(body.error).not.toContain("test-key-not-real");
});
