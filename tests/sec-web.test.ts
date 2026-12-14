import { afterAll, expect, test } from "bun:test";
import { mkdtemp, readdir, rm, writeFile, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import nextConfig, { STATIC_HEADERS, STATIC_SOURCES } from "../next.config.ts";
import { config as proxyConfig } from "../proxy.ts";
import { buildSecurityHeaders } from "../lib/security/headers.ts";
import { RateLimiter } from "../lib/security/ratelimit.ts";
import { sameOrigin } from "../lib/security/origin.ts";
import { FileStore, newId } from "../lib/store.ts";
import { toPublic } from "../lib/public.ts";
import { GET as health } from "../app/api/health/route.ts";
import { GET as stats } from "../app/api/stats/route.ts";
import { DELETE as del, GET as getOne } from "../app/api/investigations/[id]/route.ts";
import type { Investigation } from "../lib/types.ts";

const dirs: string[] = [];
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

function inv(over: Partial<Investigation> = {}): Investigation {
  return {
    id: newId(),
    createdAt: new Date().toISOString(),
    status: "done",
    step: "done",
    input: { kind: "text", text: "A claim used only by the web security tests" },
    sha256: "b".repeat(64),
    claims: [],
    tokens: 0,
    report: { label: "inconclusive", summary: "s", explanation: "x", perClaim: [], gaps: [], checkedAt: new Date().toISOString(), strength: "none" },
    ...over,
  };
}

test("paths the proxy skips get every security header, with a CSP that allows nothing", async () => {
  const rules = await nextConfig("phase-production-server").headers!();
  expect(rules.map((r) => r.source)).toEqual(STATIC_SOURCES);
  const page = buildSecurityHeaders({ nonce: "n", dev: false });
  const stat = Object.fromEntries(STATIC_HEADERS.map((h) => [h.key, h.value]));
  for (const k of Object.keys(page)) expect(stat[k]).toBeTruthy();
  for (const k of Object.keys(page)) if (k !== "Content-Security-Policy") expect(stat[k]).toBe(page[k]);
  expect(stat["Content-Security-Policy"]).toContain("default-src 'none'");
  expect(stat["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
});

test("the proxy matcher only skips real static prefixes", () => {
  const re = new RegExp(`^${proxyConfig.matcher[0].source}$`);
  for (const p of ["/", "/check", "/api/investigations", "/report/abc", "/_next/staticx", "/fontsx"]) expect(re.test(p)).toBe(true);
  for (const p of ["/_next/static/chunks/a.js", "/fonts/inter.woff2", "/_next/image", "/favicon.ico"]) expect(re.test(p)).toBe(false);
});

test("rate limiter memory stays bounded under a flood of fresh keys and still limits", () => {
  let now = 0;
  const rl = new RateLimiter(2, 1, () => now, 100);
  for (let i = 0; i < 5000; i++) {
    now += 1;
    rl.take(`k${i}`);
  }
  expect(rl.size).toBeLessThanOrEqual(100);
  expect(rl.take("same").ok).toBe(true);
  expect(rl.take("same").ok).toBe(true);
  expect(rl.take("same").ok).toBe(false);
});

test("rate limiter drops buckets that have fully refilled", () => {
  let now = 0;
  const rl = new RateLimiter(2, 1, () => now, 3);
  for (const k of ["a", "b", "c"]) rl.take(k);
  now = 10_000; // all three are full again
  rl.take("d"); // over the cap: triggers a prune
  expect(rl.size).toBe(1);
});

test("origin check refuses cross-site, mismatched and opaque origins", () => {
  const h = (o: Record<string, string>) => new Headers(o);
  expect(sameOrigin(h({ origin: "https://fakt.example", host: "fakt.example" }))).toBe(true);
  expect(sameOrigin(h({ origin: "https://evil.example", host: "fakt.example" }))).toBe(false);
  expect(sameOrigin(h({ origin: "null", host: "fakt.example" }))).toBe(false);
  expect(sameOrigin(h({ origin: "https://fakt.example.evil.example", host: "fakt.example" }))).toBe(false);
  expect(sameOrigin(h({ "sec-fetch-site": "cross-site", host: "fakt.example" }))).toBe(false);
});

test("file store writes atomically and leaves no temp files", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "fakt-sec-"));
  dirs.push(dir);
  const s = new FileStore(dir, 7);
  const a = inv();
  await s.put(a);
  await s.put({ ...a, step: "done" });
  const names = await readdir(dir);
  expect(names).toEqual([`${a.id}.json`]);
  expect((await new FileStore(dir, 7).get(a.id))?.id).toBe(a.id);
});

test("file store refuses path-like ids and never touches files outside its folder", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "fakt-sec-"));
  dirs.push(dir);
  const s = new FileStore(dir, 7);
  for (const id of ["../secret", "..%2fsecret", "a/b", "", "x".repeat(23)]) {
    expect(await s.get(id)).toBeUndefined();
    expect(await s.delete(id)).toBe(false);
  }
  await expect(s.put(inv({ id: "../../escape" }))).rejects.toThrow();
});

test("retention sweep deletes expired reports from disk and memory, and old temp files", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "fakt-sec-"));
  dirs.push(dir);
  let now = Date.now();
  const s = new FileStore(dir, 1, () => now);
  const old = inv();
  await s.put(old);
  const stray = path.join(dir, `${newId()}.json.0123456789ab.tmp`);
  await writeFile(stray, "{");
  await utimes(stray, new Date(now - 120_000), new Date(now - 120_000));
  expect((await s.summary()).total).toBe(1);
  now += 2 * 86_400_000 + 60 * 60 * 1000 + 1; // past retention and the sweep interval
  expect((await s.summary()).total).toBe(0);
  expect(await readdir(dir)).toEqual([]);
  expect(await s.findByHash(old.sha256)).toBeUndefined();
});

test("public view never carries the delete token hash", () => {
  const pub = toPublic(inv({ deleteTokenHash: "c".repeat(64) }), true) as Record<string, unknown>;
  expect(JSON.stringify(pub)).not.toContain("c".repeat(64));
});

test("health and stats expose no keys and are never cached", async () => {
  const secret = "sk-test-secret-value-should-not-leak";
  const prev = process.env.LLM_API_KEY;
  process.env.LLM_API_KEY = secret;
  try {
    const h = await health();
    expect(h.headers.get("cache-control")).toBe("no-store");
    expect(await h.text()).not.toContain(secret);
    const s = await stats(new Request("https://fakt.example/api/stats", { headers: { "x-forwarded-for": "sec-stats" } }));
    expect(s.headers.get("cache-control")).toBe("no-store");
    const body = await s.text();
    expect(body).not.toContain(secret);
    expect(body).not.toMatch(/"id"|sha256|deleteToken/);
  } finally {
    if (prev === undefined) delete process.env.LLM_API_KEY;
    else process.env.LLM_API_KEY = prev;
  }
});

test("report GET and DELETE: bad ids 404 without touching disk, DELETE needs origin and the creator token", async () => {
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const ip = () => ({ "x-forwarded-for": `sec-${Math.random()}` });
  const r = await getOne(new Request("https://fakt.example/api/investigations/x", { headers: ip() }), ctx("../../etc/passwd"));
  expect(r.status).toBe(404);
  expect(r.headers.get("cache-control")).toBe("no-store");
  const cross = await del(
    new Request("https://fakt.example/api/investigations/x", { method: "DELETE", headers: { ...ip(), origin: "https://evil.example", host: "fakt.example" } }),
    ctx(newId()),
  );
  expect(cross.status).toBe(403);
});

test("a short WhatsApp app secret counts as unset, so the webhook fails closed", async () => {
  const { getConfig } = await import("../lib/config.ts");
  const prev = process.env.WHATSAPP_APP_SECRET;
  try {
    process.env.WHATSAPP_APP_SECRET = "short";
    expect(getConfig().whatsappAppSecret).toBe("");
    process.env.WHATSAPP_APP_SECRET = "  ";
    expect(getConfig().whatsappAppSecret).toBe("");
    process.env.WHATSAPP_APP_SECRET = "0123456789abcdef0123456789abcdef";
    expect(getConfig().whatsappAppSecret).toBe("0123456789abcdef0123456789abcdef");
  } finally {
    if (prev === undefined) delete process.env.WHATSAPP_APP_SECRET;
    else process.env.WHATSAPP_APP_SECRET = prev;
  }
});
