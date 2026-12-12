import { inflateRawSync } from "node:zlib";

/**
 * A minimal, bounded ZIP reader for Office files (docx, xlsx, pptx). It reads the central directory
 * and extracts only small named entries. Nothing is written to disk and nothing is executed.
 */

const MAX_ENTRIES = 2000;
const MAX_ENTRY_OUTPUT = 262_144; // stops a zip bomb: inflate refuses to produce more than this

export type ZipEntry = { name: string; method: number; compSize: number; offset: number };

export function listZip(b: Uint8Array): ZipEntry[] | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65_535); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  if (count > MAX_ENTRIES) return null;
  const out: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (p + 46 > b.length || v.getUint32(p, true) !== 0x02014b50) return null;
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    if (p + 46 + nameLen > b.length) return null;
    out.push({
      name: Buffer.from(b.buffer, b.byteOffset + p + 46, nameLen).toString("utf8"),
      method: v.getUint16(p + 10, true),
      compSize: v.getUint32(p + 20, true),
      offset: v.getUint32(p + 42, true),
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

export function readEntry(b: Uint8Array, e: ZipEntry): string | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (e.offset + 30 > b.length || v.getUint32(e.offset, true) !== 0x04034b50) return null;
  const start = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
  if (start + e.compSize > b.length) return null;
  const raw = b.subarray(start, start + e.compSize);
  try {
    if (e.method === 0) return Buffer.from(raw.subarray(0, MAX_ENTRY_OUTPUT)).toString("utf8");
    if (e.method === 8) return inflateRawSync(raw, { maxOutputLength: MAX_ENTRY_OUTPUT }).toString("utf8");
  } catch {
    return null;
  }
  return null;
}

/** True for a ZIP that has the parts every docx, xlsx and pptx file has. Other zips are not accepted. */
export function isOfficeZip(b: Uint8Array): boolean {
  const entries = listZip(b);
  if (!entries) return false;
  const names = new Set(entries.map((e) => e.name));
  return names.has("[Content_Types].xml") && entries.some((e) => /^(word|xl|ppt)\//.test(e.name));
}

/** The document properties and custom properties, which hold the creating application and any tags. */
export function officeProperties(b: Uint8Array): string {
  const entries = listZip(b) ?? [];
  const wanted = new Set(["docProps/app.xml", "docProps/core.xml", "docProps/custom.xml"]);
  // Each name is read once, at its first listing. A hostile file can list the same entry thousands
  // of times; reading every copy would inflate hundreds of MB from one small upload.
  const seen = new Set<string>();
  return entries
    .filter((e) => wanted.has(e.name) && !seen.has(e.name) && seen.add(e.name))
    .map((e) => readEntry(b, e) ?? "")
    .join("\n");
}
