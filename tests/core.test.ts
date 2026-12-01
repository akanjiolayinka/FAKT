import { test, expect } from "bun:test";
import { parseCreateRequest, ValidationError } from "../lib/validate.ts";
import { RateLimiter, SpendCap } from "../lib/security/ratelimit.ts";
import { MemoryStore, ID_PATTERN, newId } from "../lib/store.ts";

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

test("memory store finds finished reports by hash", async () => {
  const s = new MemoryStore();
  const inv = { id: newId(), createdAt: new Date().toISOString(), status: "done", step: "done", input: { kind: "text", text: "x" }, sha256: "abc", claims: [], tokens: 0 } as const;
  await s.put(inv as never);
  expect((await s.findByHash("abc"))?.id).toBe(inv.id);
  expect(await s.delete(inv.id)).toBe(true);
  expect(await s.get(inv.id)).toBeUndefined();
});


test("media details are validated strictly", () => {
  const h = "a".repeat(64);
  const ok = parseCreateRequest({ kind: "text", text: "Polling day moved to Friday", media: { type: "png", sha256: h, cleanedSha256: h, removed: [] } }, 4000);
  expect(ok.media?.sha256).toBe(h);
  const bad = (m: unknown) => () => parseCreateRequest({ kind: "text", text: "Polling day moved to Friday", media: m }, 4000);
  expect(bad({ type: "exe", sha256: h, cleanedSha256: h, removed: [] })).toThrow(ValidationError);
  expect(bad({ type: "png", sha256: "zz", cleanedSha256: h, removed: [] })).toThrow(ValidationError);
  expect(bad({ type: "png", sha256: h, cleanedSha256: h, removed: [], extra: 1 })).toThrow(ValidationError);
  expect(() => parseCreateRequest({ kind: "url", url: "https://example.com", media: { type: "png", sha256: h, cleanedSha256: h, removed: [] } }, 4000)).toThrow(ValidationError);
});
