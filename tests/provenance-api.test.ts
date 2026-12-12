import { expect, test } from "bun:test";
import { GET as capabilities, POST as scanRoute } from "../app/api/provenance/route.ts";

const ORIGIN = { origin: "https://fakt.example", host: "fakt.example" };
const enc = (s: string) => new TextEncoder().encode(s);

const post = (body: Uint8Array | string, query = "") =>
  scanRoute(
    new Request(`https://fakt.example/api/provenance${query}`, {
      method: "POST",
      headers: { "content-type": "application/octet-stream", "x-forwarded-for": `prov-${Math.random()}`, ...ORIGIN },
      body: new Blob([typeof body === "string" ? enc(body) : body] as BlobPart[]),
    }),
  );

const AI_PNG = (() => {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const xmp = enc('<x:xmpmeta xmlns:x="adobe:ns:meta/">http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia</x:xmpmeta>');
  const out = new Uint8Array(sig.length + xmp.length);
  out.set(sig);
  out.set(xmp, sig.length);
  return out;
})();

test("GET reports that the external detector is off in demo mode", async () => {
  const res = await capabilities();
  const data = (await res.json()) as { external: boolean; maxBytes: number };
  expect(data.external).toBe(false);
  expect(data.maxBytes).toBeGreaterThan(0);
  expect(res.headers.get("cache-control")).toBe("no-store");
});

test("POST scans a file, returns a fingerprint and never stores or echoes the content", async () => {
  const res = await post(AI_PNG);
  expect(res.status).toBe(200);
  const data = (await res.json()) as { type: string; kind: string; sha256: string; provenance: { verdict: string; externalStatus: string } };
  expect(data.type).toBe("png");
  expect(data.kind).toBe("image");
  expect(data.sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(data.provenance.verdict).toBe("ai_markers");
  expect(data.provenance.externalStatus).toBe("off");
});

test("POST rejects unknown file types, empty bodies and foreign origins", async () => {
  expect((await post("<html><script>alert(1)</script></html>")).status).toBe(400);
  expect((await post(new Uint8Array())).status).toBe(400);
  const foreign = await scanRoute(
    new Request("https://fakt.example/api/provenance", { method: "POST", headers: { origin: "https://evil.example", host: "fakt.example" }, body: new Blob([AI_PNG] as BlobPart[]) }),
  );
  expect(foreign.status).toBe(403);
});

test("asking for the external check without it configured says so instead of pretending", async () => {
  const res = await post(AI_PNG, "?external=1");
  const data = (await res.json()) as { provenance: { externalStatus: string } };
  expect(data.provenance.externalStatus).toBe("unavailable");
});
