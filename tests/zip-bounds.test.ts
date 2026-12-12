import { test, expect } from "bun:test";
import { makeZip } from "./helpers-zip.ts";
import { listZip, officeProperties } from "../lib/security/zip.ts";

/** Repeats one central-directory record `times` times, as a hostile file could, all pointing at the same data. */
function duplicateEntry(zip: Uint8Array, name: string, times: number): Uint8Array {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const eocd = zip.length - 22;
  const cdSize = v.getUint32(eocd + 12, true);
  const cdOffset = v.getUint32(eocd + 16, true);
  const count = v.getUint16(eocd + 10, true);
  const records: Uint8Array[] = [];
  let p = cdOffset;
  for (let n = 0; n < count; n++) {
    const len = 46 + v.getUint16(p + 28, true) + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    const rec = zip.subarray(p, p + len);
    const recName = Buffer.from(rec.subarray(46, 46 + v.getUint16(p + 28, true))).toString("utf8");
    records.push(rec);
    if (recName === name) for (let k = 1; k < times; k++) records.push(rec);
    p += len;
  }
  const cd = Buffer.concat(records);
  const end = Buffer.from(zip.subarray(eocd));
  end.writeUInt16LE(records.length, 8);
  end.writeUInt16LE(records.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(cdOffset, 16);
  expect(cdSize).toBeGreaterThan(0);
  return new Uint8Array(Buffer.concat([zip.subarray(0, cdOffset), cd, end]));
}

test("a property file listed many times is read once, so one upload cannot force hundreds of MB of inflation", () => {
  const big = "<Application>A</Application>" + "A".repeat(250_000); // just under the 256 KB cap, compresses to a few hundred bytes
  const zip = makeZip({ "[Content_Types].xml": "<Types/>", "word/document.xml": "<w/>", "docProps/app.xml": big });
  const hostile = duplicateEntry(zip, "docProps/app.xml", 1500);
  expect(listZip(hostile)?.filter((e) => e.name === "docProps/app.xml").length).toBe(1500);
  const t0 = performance.now();
  const props = officeProperties(hostile);
  const ms = performance.now() - t0;
  expect(props.length).toBeLessThanOrEqual(262_144 + 10);
  expect(ms).toBeLessThan(1000);
});
