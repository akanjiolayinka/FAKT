import { test, expect } from "bun:test";
import { detectType, inspectImage, signMediaReceipt, stripMetadata, UploadError, verifyMediaReceipt } from "../lib/security/upload.ts";

const jpegWithExif = () => {
  const exif = [0xff, 0xe1, 0x00, 0x0a, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x47, 0x50]; // len 10: "Exif\0\0GP"
  const app12 = [0xff, 0xec, 0x00, 0x04, 0x41, 0x42];
  const dqt = [0xff, 0xdb, 0x00, 0x04, 0x01, 0x02];
  const tem = [0xff, 0x01];
  const sos = [0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9];
  return new Uint8Array([0xff, 0xd8, ...exif, ...app12, ...dqt, ...tem, ...sos]);
};

const pngWithText = () => {
  const chunk = (type: string, data: number[]) => {
    const len = data.length;
    return [len >>> 24, (len >> 16) & 255, (len >> 8) & 255, len & 255, ...[...type].map((c) => c.charCodeAt(0)), ...data, 0, 0, 0, 0];
  };
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk("IHDR", new Array(13).fill(0)), ...chunk("tEXt", [65, 0, 66]), ...chunk("IEND", [])]);
};

const webpWithExifAndXmp = () => {
  const chunk = (fourcc: string, data: number[]) => {
    const len = data.length;
    const pad = len % 2 === 1 ? [0] : [];
    return [...[...fourcc].map((c) => c.charCodeAt(0)), len & 255, (len >> 8) & 255, (len >> 16) & 255, (len >>> 24) & 255, ...data, ...pad];
  };
  // VP8X flags: EXIF (0x08) | XMP (0x04) | Alpha (0x10) = 0x1c
  const vp8x = chunk("VP8X", [0x1c, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const vp8 = chunk("VP8 ", [0x01, 0x02, 0x03, 0x04]);
  const exif = chunk("EXIF", [0x45, 0x78, 0x69, 0x66, 0x00]); // odd length to test padding
  const xmp = chunk("XMP ", [0x3c, 0x78, 0x3e, 0x3c]);
  const body = [...vp8x, ...vp8, ...exif, ...xmp];
  const riffSize = body.length + 4;
  return new Uint8Array([
    ...[..."RIFF"].map((c) => c.charCodeAt(0)),
    riffSize & 255, (riffSize >> 8) & 255, (riffSize >> 16) & 255, (riffSize >>> 24) & 255,
    ...[..."WEBP"].map((c) => c.charCodeAt(0)),
    ...body,
  ]);
};

test("identifies images by content, not by name", () => {
  expect(detectType(jpegWithExif())).toBe("jpeg");
  expect(detectType(pngWithText())).toBe("png");
  expect(detectType(webpWithExifAndXmp())).toBe("webp");
  expect(detectType(new TextEncoder().encode("<html><script>alert(1)</script>"))).toBeNull();
  expect(detectType(new TextEncoder().encode("MZ executable"))).toBeNull();
});

test("removes EXIF and vendor APPn from a JPEG and handles standalone markers", () => {
  const { out, removed } = stripMetadata(jpegWithExif(), "jpeg");
  expect([...removed]).toContain("Camera and location details (EXIF)");
  expect([...removed]).toContain("Vendor metadata");
  expect(out.length).toBeLessThan(jpegWithExif().length);
  expect([...out].slice(0, 2)).toEqual([0xff, 0xd8]);
  expect(String.fromCharCode(...out)).not.toContain("Exif");
});

test("removes text chunks from a PNG", () => {
  const { out, removed } = stripMetadata(pngWithText(), "png");
  expect([...removed]).toContain("Embedded text and comments");
  expect(String.fromCharCode(...out)).not.toContain("tEXt");
  expect(String.fromCharCode(...out)).toContain("IEND");
});

test("removes EXIF and XMP from WebP and clears VP8X feature bits", () => {
  const raw = webpWithExifAndXmp();
  const { out, removed } = stripMetadata(raw, "webp");
  expect([...removed]).toContain("Camera and location details (EXIF)");
  expect([...removed]).toContain("Embedded XMP data");
  expect(String.fromCharCode(...out)).not.toContain("EXIF");
  expect(String.fromCharCode(...out)).not.toContain("XMP ");
  // VP8X starts at offset 12, flags byte is at offset 20: alpha (0x10) preserved, EXIF (0x08) & XMP (0x04) cleared.
  expect(out[20]).toBe(0x10);
});

test("inspect returns two different fingerprints when metadata was removed", () => {
  const r = inspectImage(jpegWithExif(), 1_000_000);
  expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(r.cleanedSha256).not.toBe(r.sha256);
  expect(r.removed.length).toBe(2);
});

test("rejects empty, oversized, unsupported and header-only/truncated files", () => {
  expect(() => inspectImage(new Uint8Array(), 100)).toThrow(UploadError);
  expect(() => inspectImage(jpegWithExif(), 5)).toThrow(UploadError);
  expect(() => inspectImage(new TextEncoder().encode("hello world this is text"), 1000)).toThrow(UploadError);
  expect(() => inspectImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0x00]), 1000)).toThrow(UploadError);
  // JPEG with no SOS scan
  expect(() => inspectImage(new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x04, 0x01, 0x02]), 1000)).toThrow(UploadError);
});

test("media receipts sign and verify integrity claims and reject tampering or expiry", () => {
  const r = inspectImage(jpegWithExif(), 1_000_000);
  const media = { type: r.type, sha256: r.sha256, cleanedSha256: r.cleanedSha256, removed: r.removed };
  const receipt = signMediaReceipt(media, 1000);
  expect(verifyMediaReceipt(media, receipt, 2000)).toBe(true);
  expect(verifyMediaReceipt({ ...media, sha256: "0".repeat(64) }, receipt, 2000)).toBe(false);
  expect(verifyMediaReceipt({ ...media, removed: ["Forged claim"] }, receipt, 2000)).toBe(false);
  expect(verifyMediaReceipt(media, receipt, 1000 + 31 * 60 * 1000)).toBe(false);
});
