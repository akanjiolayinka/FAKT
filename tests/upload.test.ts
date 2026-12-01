import { test, expect } from "bun:test";
import { detectType, inspectImage, stripMetadata, UploadError } from "../lib/security/upload.ts";

const jpegWithExif = () => {
  const exif = [0xff, 0xe1, 0x00, 0x0a, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x47, 0x50]; // len 10: "Exif\0\0GP"
  const dqt = [0xff, 0xdb, 0x00, 0x04, 0x01, 0x02];
  const sos = [0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9];
  return new Uint8Array([0xff, 0xd8, ...exif, ...dqt, ...sos]);
};

const pngWithText = () => {
  const chunk = (type: string, data: number[]) => {
    const len = data.length;
    return [len >>> 24, (len >> 16) & 255, (len >> 8) & 255, len & 255, ...[...type].map((c) => c.charCodeAt(0)), ...data, 0, 0, 0, 0];
  };
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk("IHDR", new Array(13).fill(0)), ...chunk("tEXt", [65, 0, 66]), ...chunk("IEND", [])]);
};

test("identifies images by content, not by name", () => {
  expect(detectType(jpegWithExif())).toBe("jpeg");
  expect(detectType(pngWithText())).toBe("png");
  expect(detectType(new TextEncoder().encode("<html><script>alert(1)</script>"))).toBeNull();
  expect(detectType(new TextEncoder().encode("MZ executable"))).toBeNull();
});

test("removes EXIF from a JPEG and keeps the image data", () => {
  const { out, removed } = stripMetadata(jpegWithExif(), "jpeg");
  expect([...removed]).toContain("Camera and location details (EXIF)");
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

test("inspect returns two different fingerprints when metadata was removed", () => {
  const r = inspectImage(jpegWithExif(), 1_000_000);
  expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(r.cleanedSha256).not.toBe(r.sha256);
  expect(r.removed.length).toBe(1);
});

test("rejects empty, oversized and unsupported files", () => {
  expect(() => inspectImage(new Uint8Array(), 100)).toThrow(UploadError);
  expect(() => inspectImage(jpegWithExif(), 5)).toThrow(UploadError);
  expect(() => inspectImage(new TextEncoder().encode("hello world this is text"), 1000)).toThrow(UploadError);
});

test("rejects a truncated JPEG segment", () => {
  expect(() => inspectImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0x00]), 1000)).toThrow(UploadError);
});
