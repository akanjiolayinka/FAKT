import { afterAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import path from "node:path";
import { GET as health } from "../app/api/health/route.ts";
import { POST as createInvestigationRoute } from "../app/api/investigations/route.ts";
import { DELETE as deleteInvestigationRoute, GET as getInvestigationRoute } from "../app/api/investigations/[id]/route.ts";
import { POST as uploadMediaRoute } from "../app/api/media/route.ts";

// A minimal valid 1x1 PNG, used to get a real signed receipt from /api/media.
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

// These exercise the real exported route handlers with plain Web Request objects
// (the handlers only use standard Request/Headers members), not a running server.

const ORIGIN = { origin: "https://fakt.example", host: "fakt.example" };
const createdIds: string[] = [];

afterAll(async () => {
  await Promise.all(
    createdIds.map((id) => rm(path.join(process.cwd(), ".data", "investigations", `${id}.json`), { force: true })),
  );
});

function postJson(body: unknown, headers: Record<string, string> = {}, ip = `test-${Math.random()}`) {
  return new Request("https://fakt.example/api/investigations", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip, ...ORIGIN, ...headers },
    body: JSON.stringify(body),
  });
}

async function createOne(ip = `test-${Math.random()}`) {
  const res = await createInvestigationRoute(postJson({ kind: "text", text: "Voter registration closes on 30 June at 5pm" }, {}, ip));
  const data = (await res.json()) as { id: string; deleteToken: string };
  createdIds.push(data.id);
  return { res, data };
}

test("GET /api/health reports ok and mode, never cached", async () => {
  const res = await health();
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const body = (await res.json()) as { ok: boolean; mode: string };
  expect(body.ok).toBe(true);
  expect(["fake", "live"]).toContain(body.mode);
});

test("POST /api/investigations rejects cross-site origin before anything else", async () => {
  const res = await createInvestigationRoute(
    postJson({ kind: "text", text: "Voter registration closes on 30 June at 5pm" }, { origin: "https://evil.example" }),
  );
  expect(res.status).toBe(403);
});

test("POST /api/investigations rejects a non-JSON content type", async () => {
  const req = new Request("https://fakt.example/api/investigations", {
    method: "POST",
    headers: { "content-type": "text/plain", "x-forwarded-for": `test-${Math.random()}`, ...ORIGIN },
    body: "kind=text&text=hello",
  });
  const res = await createInvestigationRoute(req);
  expect(res.status).toBe(415);
});

test("POST /api/investigations rejects malformed JSON", async () => {
  const req = new Request("https://fakt.example/api/investigations", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `test-${Math.random()}`, ...ORIGIN },
    body: "{not json",
  });
  const res = await createInvestigationRoute(req);
  expect(res.status).toBe(400);
});

test("POST /api/investigations rejects an oversized body", async () => {
  const res = await createInvestigationRoute(postJson({ kind: "text", text: "a".repeat(20_000) }));
  expect(res.status).toBe(413);
});

test("POST /api/investigations rejects attached media without a valid receipt", async () => {
  const h = "a".repeat(64);
  const res = await createInvestigationRoute(
    postJson({
      kind: "text",
      text: "Voter registration closes on 30 June at 5pm",
      media: { type: "png", sha256: h, cleanedSha256: h, removed: [] },
    }),
  );
  expect(res.status).toBe(400);
});

test("POST /api/investigations succeeds and returns an id and a deleteToken", async () => {
  const { res, data } = await createOne();
  expect(res.status).toBe(202);
  expect(typeof data.id).toBe("string");
  expect(data.id.length).toBeGreaterThan(10);
  expect(typeof data.deleteToken).toBe("string");
  expect(data.deleteToken.length).toBeGreaterThan(10);
});

test("POST /api/investigations rate-limits a single client after enough requests", async () => {
  const ip = `rate-limit-${Math.random()}`;
  const results: number[] = [];
  for (let i = 0; i < 8; i++) {
    const res = await createInvestigationRoute(postJson({ kind: "text", text: `Claim number ${i} about the election` }, {}, ip));
    results.push(res.status);
    if (res.status === 202) createdIds.push(((await res.clone().json()) as { id: string }).id);
  }
  expect(results).toContain(429);
  const blocked = results.indexOf(429);
  expect(blocked).toBeGreaterThan(0); // some requests succeed before the limiter trips
});

test("GET /api/investigations/[id] returns 404 for an unknown or malformed id", async () => {
  const unknown = await getInvestigationRoute(new Request("https://fakt.example"), { params: Promise.resolve({ id: "x".repeat(22) }) });
  expect(unknown.status).toBe(404);
  const malformed = await getInvestigationRoute(new Request("https://fakt.example"), { params: Promise.resolve({ id: "../../etc/passwd" }) });
  expect(malformed.status).toBe(404);
});

test("GET /api/investigations/[id] never exposes deleteTokenHash or raw token fields", async () => {
  const { data } = await createOne();
  const res = await getInvestigationRoute(new Request("https://fakt.example"), { params: Promise.resolve({ id: data.id }) });
  expect(res.status).toBe(200);
  const body = (await res.json()) as Record<string, unknown>;
  expect(body.id).toBe(data.id);
  expect("deleteTokenHash" in body).toBe(false);
  expect("tokens" in body).toBe(false);
});

test("DELETE /api/investigations/[id] requires same-origin", async () => {
  const { data } = await createOne();
  const req = new Request("https://fakt.example", { method: "DELETE", headers: { origin: "https://evil.example", host: "fakt.example" } });
  const res = await deleteInvestigationRoute(req, { params: Promise.resolve({ id: data.id }) });
  expect(res.status).toBe(403);
});

test("DELETE /api/investigations/[id] rejects a missing or wrong delete token, accepts the right one", async () => {
  const { data } = await createOne();

  const noToken = await deleteInvestigationRoute(new Request("https://fakt.example", { method: "DELETE", headers: ORIGIN }), {
    params: Promise.resolve({ id: data.id }),
  });
  expect(noToken.status).toBe(403);

  const wrongToken = await deleteInvestigationRoute(
    new Request("https://fakt.example", { method: "DELETE", headers: { ...ORIGIN, "x-delete-token": "wrong-token" } }),
    { params: Promise.resolve({ id: data.id }) },
  );
  expect(wrongToken.status).toBe(403);

  const rightToken = await deleteInvestigationRoute(
    new Request("https://fakt.example", { method: "DELETE", headers: { ...ORIGIN, "x-delete-token": data.deleteToken } }),
    { params: Promise.resolve({ id: data.id }) },
  );
  expect(rightToken.status).toBe(200);
  expect((await rightToken.json()).deleted).toBe(true);

  const goneAfter = await getInvestigationRoute(new Request("https://fakt.example"), { params: Promise.resolve({ id: data.id }) });
  expect(goneAfter.status).toBe(404);
});

test("POST /api/media issues a receipt that POST /api/investigations then accepts", async () => {
  const mediaRes = await uploadMediaRoute(
    new Request("https://fakt.example/api/media", {
      method: "POST",
      headers: { "content-type": "image/png", "x-forwarded-for": `test-${Math.random()}`, ...ORIGIN },
      body: TINY_PNG,
    }),
  );
  expect(mediaRes.status).toBe(200);
  const media = (await mediaRes.json()) as { type: string; sha256: string; cleanedSha256: string; removed: string[]; provenance: { verdict: string }; receipt: string };
  expect(media.provenance.verdict).toBe("none_found");
  expect(media.receipt.length).toBeGreaterThan(10);

  const res = await createInvestigationRoute(
    postJson({
      kind: "text",
      text: "This claim has a verified screenshot attached for testing purposes.",
      media: { type: media.type, sha256: media.sha256, cleanedSha256: media.cleanedSha256, removed: media.removed, provenance: media.provenance },
      mediaReceipt: media.receipt,
    }),
  );
  expect(res.status).toBe(202);
  const data = (await res.json()) as { id: string };
  createdIds.push(data.id);
});

test("DELETE /api/investigations/[id] returns 404 for an unknown id even with same origin", async () => {
  const res = await deleteInvestigationRoute(new Request("https://fakt.example", { method: "DELETE", headers: ORIGIN }), {
    params: Promise.resolve({ id: "y".repeat(22) }),
  });
  expect(res.status).toBe(404);
});

// A minimal WAV: 8 kHz, 8-bit mono, 2 seconds of silence.
function tinyWav(seconds: number): Uint8Array {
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

function postMedia(body: Uint8Array, type = "application/octet-stream") {
  return uploadMediaRoute(
    new Request("https://fakt.example/api/media", {
      method: "POST",
      headers: { "content-type": type, "x-forwarded-for": `test-${Math.random()}`, ...ORIGIN },
      body: body as Uint8Array<ArrayBuffer>,
    }),
  );
}

test("POST /api/media fingerprints a short recording, and its receipt is accepted with the length", async () => {
  const res = await postMedia(tinyWav(2), "audio/wav");
  expect(res.status).toBe(200);
  const m = (await res.json()) as { kind: string; type: string; sha256: string; cleanedSha256: string; removed: string[]; durationSeconds: number; provenance: unknown; receipt: string };
  expect(m.kind).toBe("recording");
  expect(m.type).toBe("wav");
  expect(m.durationSeconds).toBe(2);
  expect(m.removed).toEqual([]);
  expect(m.cleanedSha256).toBe(m.sha256);

  const media = { type: m.type, sha256: m.sha256, cleanedSha256: m.cleanedSha256, removed: m.removed, provenance: m.provenance, durationSeconds: m.durationSeconds };
  const ok = await createInvestigationRoute(
    postJson({ kind: "text", text: "This claim has a verified recording attached for testing purposes.", media, mediaReceipt: m.receipt }),
  );
  expect(ok.status).toBe(202);
  createdIds.push(((await ok.json()) as { id: string }).id);

  // Changing the length breaks the receipt.
  const forged = await createInvestigationRoute(
    postJson({ kind: "text", text: "This claim has a verified recording attached for testing purposes.", media: { ...media, durationSeconds: 1 }, mediaReceipt: m.receipt }),
  );
  expect(forged.status).toBe(400);
});

test("POST /api/media rejects long or unknown files with plain messages", async () => {
  const long = await postMedia(tinyWav(200));
  expect(long.status).toBe(400);
  expect(((await long.json()) as { error: string }).error).toContain("too long");
  const mp3 = await postMedia(new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0]));
  expect(mp3.status).toBe(400);
  expect(((await mp3.json()) as { error: string }).error).toContain("recordings");
});
