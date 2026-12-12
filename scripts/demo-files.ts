// Writes small synthetic files to ./demo-files so the file check can be shown without real AI media.
// Run: bun run demo:files. Nothing here is a real photo, recording or document.
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const enc = (s: string) => new TextEncoder().encode(s);

function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(enc(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function cat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function png(xmp?: string): Uint8Array {
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, 1);
  v.setUint32(4, 1);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr)];
  if (xmp) parts.push(chunk("iTXt", cat(enc("XML:com.adobe.xmp"), new Uint8Array([0, 0, 0, 0, 0]), enc(xmp))));
  parts.push(chunk("IDAT", new Uint8Array(deflateSync(new Uint8Array([0, 200, 200, 200])))), chunk("IEND", new Uint8Array()));
  return cat(...parts);
}

const xmp = (inner: string) => `<?xpacket begin=""?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">${inner}</rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

/** A tiny stored (uncompressed) zip with the parts of a Word file. */
function docx(application: string): Uint8Array {
  const files: Record<string, string> = {
    "[Content_Types].xml": "<Types/>",
    "word/document.xml": "<w:document/>",
    "docProps/app.xml": `<Properties><Application>${application}</Application></Properties>`,
  };
  const locals: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = enc(name);
    const d = enc(text);
    const lh = new Uint8Array(30 + n.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint32(14, crc32(d), true);
    lv.setUint32(18, d.length, true);
    lv.setUint32(22, d.length, true);
    lv.setUint16(26, n.length, true);
    lh.set(n, 30);
    const ch = new Uint8Array(46 + n.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint32(16, crc32(d), true);
    cv.setUint32(20, d.length, true);
    cv.setUint32(24, d.length, true);
    cv.setUint16(28, n.length, true);
    cv.setUint32(42, offset, true);
    ch.set(n, 46);
    locals.push(lh, d);
    central.push(ch);
    offset += lh.length + d.length;
  }
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, central.length, true);
  ev.setUint16(10, central.length, true);
  ev.setUint32(12, central.reduce((s, c) => s + c.length, 0), true);
  ev.setUint32(16, offset, true);
  return cat(...locals, ...central, end);
}

mkdirSync("demo-files", { recursive: true });

writeFileSync(
  "demo-files/sample-ai-tagged.png",
  png(xmp('<rdf:Description xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"><Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType></rdf:Description>')),
);
writeFileSync("demo-files/sample-clean.png", png());
writeFileSync(
  "demo-files/sample-ai-voice.mp3",
  cat(enc("ID3\u0004\u0000\u0000\u0000\u0000\u0000\u001e"), enc("TSSE"), new Uint8Array([0, 0, 0, 0x10, 0, 0, 3]), enc("Made with ElevenLabs"), new Uint8Array(64)),
);
writeFileSync(
  "demo-files/sample-ai-document.pdf",
  enc("%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>\nendobj\n4 0 obj\n<< /Producer (Adobe Firefly) /Creator (FAKT demo) >>\nendobj\ntrailer\n<< /Root 1 0 R /Info 4 0 R >>\n%%EOF\n"),
);

writeFileSync("demo-files/sample-ai-document.docx", docx("Adobe Firefly"));

console.info("Wrote demo-files/: sample-ai-tagged.png, sample-clean.png, sample-ai-voice.mp3, sample-ai-document.pdf, sample-ai-document.docx");
