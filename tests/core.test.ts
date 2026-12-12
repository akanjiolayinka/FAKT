import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test, expect } from "bun:test";
import { parseCreateRequest, ValidationError } from "../lib/validate.ts";
import { clientKey, RateLimiter, SpendCap } from "../lib/security/ratelimit.ts";
import { BodyTooLargeError, readBodyWithLimit } from "../lib/security/body.ts";
import { sameOrigin } from "../lib/security/origin.ts";
import { signMediaReceipt } from "../lib/security/upload.ts";
import { FileStore, hashDeleteToken, ID_PATTERN, MemoryStore, newId, STALE_RUNNING_MS, verifyDeleteToken } from "../lib/store.ts";
import { toPublic } from "../lib/public.ts";
import { getConfig } from "../lib/config.ts";
import { liveProviders } from "../lib/deps.ts";

test("accepts text and url, trims and normalises", () => {
  const t = parseCreateRequest({ kind: "text", text: "  Polling   day is   moved to Friday.  " }, 4000);
  expect(t.text).toBe("Polling day is moved to Friday.");
  const u = parseCreateRequest({ kind: "url", url: " https://example.com/a " }, 4000);
  expect(u.url).toBe("https://example.com/a");
});

test("truncates long text and says so", () => {
  const t = parseCreateRequest({ kind: "text", text: "a".repeat(300) }, 100);
  expect(t.text?.length).toBe(100);
  expect(t.truncated).toBe(true);
});

test("rejects unknown fields, wrong types and empty input", () => {
  expect(() => parseCreateRequest({ kind: "text", text: "hello world there", extra: 1 }, 4000)).toThrow(ValidationError);
  expect(() => parseCreateRequest({ kind: "text", text: 5 }, 4000)).toThrow(ValidationError);
  expect(() => parseCreateRequest({ kind: "text", text: "hi" }, 4000)).toThrow(ValidationError);
  expect(() => parseCreateRequest({ kind: "other" }, 4000)).toThrow(ValidationError);
  expect(() => parseCreateRequest(null, 4000)).toThrow(ValidationError);
  expect(() => parseCreateRequest([], 4000)).toThrow(ValidationError);
});

test("rate limiter blocks after capacity and refills", () => {
  let now = 0;
  const rl = new RateLimiter(2, 1, () => now);
  expect(rl.take("a").ok).toBe(true);
  expect(rl.take("a").ok).toBe(true);
  const blocked = rl.take("a");
  expect(blocked.ok).toBe(false);
  expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  expect(rl.take("b").ok).toBe(true);
  now = 2000;
  expect(rl.take("a").ok).toBe(true);
});

test("spend cap stops at the limit and resets each day", () => {
  let d = new Date("2026-01-01T10:00:00Z");
  const cap = new SpendCap(100, () => d);
  expect(cap.allowed()).toBe(true);
  cap.add(100);
  expect(cap.allowed()).toBe(false);
  d = new Date("2026-01-02T00:00:01Z");
  expect(cap.allowed()).toBe(true);
});

test("ids are unguessable and match the pattern", () => {
  const a = newId();
  expect(ID_PATTERN.test(a)).toBe(true);
  expect(a).not.toBe(newId());
  expect(ID_PATTERN.test("../../etc/passwd")).toBe(false);
});

test("memory store finds finished reports by hash, verifies delete token, and recovers stale running jobs", async () => {
  let now = 1_700_000_000_000;
  const s = new MemoryStore(7, () => now);
  const token = newId();
  const inv = {
    id: newId(),
    createdAt: new Date(now).toISOString(),
    status: "done" as const,
    step: "done" as const,
    input: { kind: "text" as const, text: "x" },
    sha256: "abc",
    claims: [],
    tokens: 42,
    demo: true,
    deleteTokenHash: hashDeleteToken(token),
  };
  await s.put(inv);
  expect((await s.findByHash("abc", { demo: true }))?.id).toBe(inv.id);
  expect(await s.findByHash("abc", { demo: false })).toBeUndefined();
  expect(verifyDeleteToken(inv, token)).toBe(true);
  expect(verifyDeleteToken(inv, "wrong")).toBe(false);
  expect(verifyDeleteToken(inv, null)).toBe(false);

  const pub = toPublic(inv);
  expect("deleteTokenHash" in pub).toBe(false);
  expect("tokens" in pub).toBe(false);
  expect(toPublic(inv, true).tokens).toBe(42);

  // Stale running investigation recovers to error
  const stuck = { ...inv, id: newId(), status: "running" as const, step: "sources" as const };
  await s.put(stuck);
  now += STALE_RUNNING_MS + 1000;
  const recovered = await s.get(stuck.id);
  expect(recovered?.status).toBe("error");
  expect(recovered?.error).toContain("interrupted");

  expect(await s.delete(inv.id)).toBe(true);
  expect(await s.get(inv.id)).toBeUndefined();
});

test("file store preserves hash cache across restarts and isolates demo vs live", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "fakt-store-"));
  try {
    const s1 = new FileStore(dir, 7);
    const inv = {
      id: newId(),
      createdAt: new Date().toISOString(),
      status: "done" as const,
      step: "done" as const,
      input: { kind: "text" as const, text: "Voter registration closes on 30 June" },
      sha256: "f".repeat(64),
      claims: [],
      tokens: 10,
      demo: false,
    };
    await s1.put(inv);

    // Simulate process restart with a fresh FileStore instance
    const s2 = new FileStore(dir, 7);
    expect((await s2.findByHash(inv.sha256, { demo: false }))?.id).toBe(inv.id);
    expect(await s2.findByHash(inv.sha256, { demo: true })).toBeUndefined();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("media details reject forged removed labels and verify HMAC receipts", () => {
  const h = "a".repeat(64);
  const validMedia = { type: "png" as const, sha256: h, cleanedSha256: h, removed: ["Embedded text and comments"] };
  const receipt = signMediaReceipt(validMedia);

  const ok = parseCreateRequest({ kind: "text", text: "Polling day moved to Friday", media: validMedia, mediaReceipt: receipt }, 4000, {
    requireMediaReceipt: true,
  });
  expect(ok.media?.sha256).toBe(h);

  const bad = (body: unknown, requireMediaReceipt = false) => () => parseCreateRequest(body, 4000, { requireMediaReceipt });
  expect(bad({ kind: "text", text: "Polling day moved to Friday", media: { ...validMedia, removed: ["FAKT certified authentic"] } })).toThrow(ValidationError);
  expect(bad({ kind: "text", text: "Polling day moved to Friday", media: validMedia, mediaReceipt: "bad.receipt" })).toThrow(ValidationError);
  expect(bad({ kind: "text", text: "Polling day moved to Friday", media: validMedia }, true)).toThrow(ValidationError);
  expect(bad({ kind: "text", text: "Polling day moved to Friday", mediaReceipt: receipt })).toThrow(ValidationError);
  expect(bad({ kind: "text", text: "Polling day moved to Friday", media: { type: "exe", sha256: h, cleanedSha256: h, removed: [] } })).toThrow(ValidationError);
  expect(bad({ kind: "text", text: "Polling day moved to Friday", media: { type: "png", sha256: "zz", cleanedSha256: h, removed: [] } })).toThrow(ValidationError);
  expect(bad({ kind: "text", text: "Polling day moved to Friday", media: { type: "png", sha256: h, cleanedSha256: h, removed: [], extra: 1 } })).toThrow(ValidationError);
  expect(bad({ kind: "url", url: "https://example.com", media: validMedia })).toThrow(ValidationError);
});

test("readBodyWithLimit enforces byte cap even on chunked streams without content-length", async () => {
  const small = new Request("https://fakt.example/api", { method: "POST", body: "hello" });
  expect(new TextDecoder().decode(await readBodyWithLimit(small, 10))).toBe("hello");

  const declaredBig = new Request("https://fakt.example/api", {
    method: "POST",
    headers: { "content-length": "999999" },
    body: "x",
  });
  await expect(readBodyWithLimit(declaredBig, 10)).rejects.toThrow(BodyTooLargeError);

  const chunked = new Request("https://fakt.example/api", {
    method: "POST",
    body: new ReadableStream({
      start(c) {
        c.enqueue(new Uint8Array(6));
        c.enqueue(new Uint8Array(6));
        c.close();
      },
    }),
  });
  await expect(readBodyWithLimit(chunked, 10)).rejects.toThrow(BodyTooLargeError);
});

test("sameOrigin rejects cross-site Sec-Fetch-Site and handles comma-separated x-forwarded-host", () => {
  expect(sameOrigin(new Headers({ host: "fakt.example", origin: "https://fakt.example" }))).toBe(true);
  expect(sameOrigin(new Headers({ "x-forwarded-host": "fakt.example, proxy.internal", origin: "https://fakt.example" }))).toBe(true);
  expect(sameOrigin(new Headers({ host: "fakt.example", origin: "https://evil.example" }))).toBe(false);
  expect(sameOrigin(new Headers({ host: "fakt.example", "sec-fetch-site": "cross-site" }))).toBe(false);
});

test("liveProviders reuses the LLM client for matching credentials", () => {
  const cfg = { ...getConfig(), llmBaseUrl: "https://llm.example/v1", llmApiKey: "k1", modelExtract: "m1", modelCompare: "m2", searchApiKey: "s1" };
  const a = liveProviders(cfg);
  const b = liveProviders(cfg);
  expect(a.llm).toBe(b.llm);
  expect(a.search).toBe(b.search);
});

test("store summary counts labels only, survives restart, and forgets deleted reports", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "fakt-sum-"));
  try {
    const base = { createdAt: new Date().toISOString(), status: "done" as const, step: "done" as const, input: { kind: "text" as const, text: "x" }, claims: [], tokens: 0 };
    const report = (label: "supported" | "contradicted") => ({ label, summary: "", explanation: "", perClaim: [], gaps: [], checkedAt: base.createdAt });
    const s = new FileStore(dir, 7);
    const a = { ...base, id: newId(), sha256: "a", report: report("supported") };
    const b = { ...base, id: newId(), sha256: "b", report: report("contradicted") };
    await s.put(a);
    await s.put(b);
    await s.put({ ...base, id: newId(), sha256: "c", status: "running" });
    const sum = await s.summary();
    expect(sum.total).toBe(2);
    expect(sum.byLabel.supported).toBe(1);
    expect(sum.byLabel.contradicted).toBe(1);
    expect(sum.last24h).toBe(2);
    expect(JSON.stringify(sum)).not.toContain(a.id);

    const s2 = new FileStore(dir, 7);
    expect((await s2.summary()).total).toBe(2);
    await s2.delete(a.id);
    expect((await s2.summary()).byLabel.supported).toBe(0);

    const m = new MemoryStore(7);
    await m.put(b);
    expect((await m.summary()).byLabel.contradicted).toBe(1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("clientKey trusts only the entries our own proxies appended", () => {
  // One trusted proxy appends the real address; whatever the client sent before it is ignored.
  const spoofed = new Headers({ "x-forwarded-for": "1.1.1.1, 2.2.2.2, 203.0.113.9" });
  expect(clientKey(spoofed, 1)).toBe("203.0.113.9");
  // Two proxies (e.g. CDN then load balancer): the client is second from the right.
  expect(clientKey(spoofed, 2)).toBe("2.2.2.2");
  // Rotating a fake left-hand value does not create a fresh bucket.
  const a = clientKey(new Headers({ "x-forwarded-for": "9.9.9.1, 203.0.113.9" }), 1);
  const b = clientKey(new Headers({ "x-forwarded-for": "9.9.9.2, 203.0.113.9" }), 1);
  expect(a).toBe(b);
});

test("clientKey handles short chains, blanks and missing headers", () => {
  expect(clientKey(new Headers({ "x-forwarded-for": "203.0.113.9" }), 3)).toBe("203.0.113.9");
  expect(clientKey(new Headers({ "x-forwarded-for": " , 203.0.113.9 , " }), 1)).toBe("203.0.113.9");
  expect(clientKey(new Headers({ "x-real-ip": "198.51.100.4" }), 1)).toBe("198.51.100.4");
  expect(clientKey(new Headers(), 1)).toBe("local");
  expect(clientKey(new Headers({ "x-forwarded-for": "a".repeat(200) }), 1).length).toBe(64);
});

test("TRUST_PROXY_HOPS defaults to 1", () => {
  expect(getConfig().trustProxyHops).toBe(1);
});
