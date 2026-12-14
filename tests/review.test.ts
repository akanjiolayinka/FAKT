import { afterAll, beforeAll, expect, test } from "bun:test";
import { POST as requestReview } from "../app/api/investigations/[id]/review/route.ts";
import { GET as queue } from "../app/api/review/route.ts";
import { POST as decide } from "../app/api/review/[id]/route.ts";
import { getStore, newId } from "../lib/store.ts";
import { applyReview, needsAutoReview, parseDecision, reviewerAuthorized } from "../lib/review.ts";
import { createInvestigation } from "../lib/pipeline/run.ts";
import type { Investigation } from "../lib/types.ts";

const TOKEN = "test-reviewer-token-0123456789abcdef";
const ORIGIN = { origin: "https://fakt.example", host: "fakt.example" };
const store = () => getStore(7);
const ids: string[] = [];
beforeAll(() => {
  process.env.REVIEW_TOKEN = TOKEN;
});
afterAll(async () => {
  delete process.env.REVIEW_TOKEN;
  for (const id of ids) await store().delete(id);
});

function report(over: Partial<Investigation> = {}): Investigation {
  const id = newId();
  ids.push(id);
  return {
    id,
    createdAt: new Date().toISOString(),
    status: "done",
    step: "done",
    input: { kind: "text", text: "A claim for review tests" },
    sha256: "a".repeat(64),
    claims: [{ id: "c1", text: "A claim", query: "q" }],
    tokens: 0,
    report: { label: "contradicted", summary: "s", explanation: "x", perClaim: [], gaps: [], checkedAt: new Date().toISOString(), strength: "moderate" },
    ...over,
  };
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const ask = (id: string, headers: Record<string, string> = ORIGIN) =>
  requestReview(new Request(`https://fakt.example/api/investigations/${id}/review`, { method: "POST", headers: { "x-forwarded-for": `r-${Math.random()}`, ...headers } }), ctx(id));
const auth = (t = TOKEN) => ({ authorization: `Bearer ${t}`, "x-forwarded-for": `r-${Math.random()}` });

test("the reviewer key is compared in constant time and must be sent as a bearer token", () => {
  expect(reviewerAuthorized(`Bearer ${TOKEN}`, TOKEN)).toBe(true);
  expect(reviewerAuthorized(`bearer ${TOKEN}`, TOKEN)).toBe(true);
  expect(reviewerAuthorized(TOKEN, TOKEN)).toBe(false);
  expect(reviewerAuthorized("Bearer wrong", TOKEN)).toBe(false);
  expect(reviewerAuthorized(`Bearer ${TOKEN}`, "")).toBe(false);
});

test("decisions need a real label (not Under Review) and a short note, and nothing else", () => {
  expect(parseDecision({ label: "supported", note: "Checked the INEC page today." })).toEqual({ label: "supported", note: "Checked the INEC page today." });
  expect(() => parseDecision({ label: "review", note: "Checked the INEC page today." })).toThrow();
  expect(() => parseDecision({ label: "supported", note: "ok" })).toThrow();
  expect(() => parseDecision({ label: "supported", note: "x".repeat(501) })).toThrow();
  expect(() => parseDecision({ label: "supported", note: "Checked the INEC page.", by: "me" })).toThrow();
});

test("FAKT queues reports for a person when its rules changed the label or a definite answer rests on limited evidence", () => {
  expect(needsAutoReview(report())).toBe(false);
  const thin = report();
  thin.report!.strength = "limited";
  expect(needsAutoReview(thin)).toBe(true);
  const adjusted = report();
  adjusted.report!.perClaim = [{ claimId: "c1", label: "inconclusive", note: "", evidence: [], weighing: { support: 0, contradict: 0, context: 0, independent: 0, strength: "none", adjusted: { from: "supported", reason: "r" } } }];
  expect(needsAutoReview(adjusted)).toBe(true);
  const demo = report();
  demo.report!.strength = "limited";
  demo.report!.demo = true;
  expect(needsAutoReview(demo)).toBe(false);
});

test("a changed label keeps the automated one; keeping the label records only the note", () => {
  const inv = report();
  const changed = applyReview(inv, "misleading", "The date was right last year but has changed.");
  expect(changed.report!.label).toBe("misleading");
  expect(changed.review).toMatchObject({ status: "reviewed", previousLabel: "contradicted" });
  const kept = applyReview(inv, "contradicted", "Confirmed against the official calendar.");
  expect(kept.review?.previousLabel).toBeUndefined();
});

test("a reader can ask for review once; the reviewer sees it, decides, and it leaves the queue", async () => {
  const inv = report();
  await store().put(inv);
  expect((await ask(inv.id, { origin: "https://evil.example", host: "fakt.example" })).status).toBe(403);
  const r1 = await ask(inv.id);
  expect(r1.status).toBe(200);
  const first = ((await r1.json()) as { review: { requestedAt: string } }).review;
  const again = ((await (await ask(inv.id)).json()) as { review: { requestedAt: string } }).review;
  expect(again.requestedAt).toBe(first.requestedAt);

  expect((await queue(new Request("https://fakt.example/api/review", { headers: auth("nope-nope-nope-nope-nope") }))).status).toBe(401);
  const q = (await (await queue(new Request("https://fakt.example/api/review", { headers: auth() }))).json()) as { items: { id: string }[] };
  expect(q.items.map((i) => i.id)).toContain(inv.id);

  const post = (body: unknown, t = TOKEN) =>
    decide(new Request(`https://fakt.example/api/review/${inv.id}`, { method: "POST", headers: { ...auth(t), "content-type": "application/json" }, body: JSON.stringify(body) }), ctx(inv.id));
  expect((await post({ label: "supported", note: "Checked the official page." }, "wrong-wrong-wrong-wrong-wrong")).status).toBe(401);
  expect((await post({ label: "review", note: "Checked the official page." })).status).toBe(400);
  const done = await post({ label: "supported", note: "Checked the official page." });
  expect(done.status).toBe(200);
  const pub = (await done.json()) as { report: { label: string }; review: { status: string; previousLabel: string }; deleteTokenHash?: string };
  expect(pub.report.label).toBe("supported");
  expect(pub.review).toMatchObject({ status: "reviewed", previousLabel: "contradicted" });
  expect(pub.deleteTokenHash).toBeUndefined();
  const q2 = (await (await queue(new Request("https://fakt.example/api/review", { headers: auth() }))).json()) as { items: { id: string }[] };
  expect(q2.items.map((i) => i.id)).not.toContain(inv.id);
});

test("review is off without a long enough key, and demo or unfinished reports cannot be queued", async () => {
  const running = report({ status: "running", report: undefined });
  await store().put(running);
  expect((await ask(running.id)).status).toBe(409);
  process.env.REVIEW_TOKEN = "short";
  expect((await ask(running.id)).status).toBe(503);
  expect((await queue(new Request("https://fakt.example/api/review", { headers: auth("short") }))).status).toBe(503);
  process.env.REVIEW_TOKEN = TOKEN;
});

test("a pending request is not copied to a cached report, but a finished review is", async () => {
  const { getDeps } = await import("../lib/deps.ts");
  const deps = getDeps();
  const { pipelineTag } = await import("../lib/pipeline/run.ts");
  const base = report({ demo: true });
  base.report!.demo = true;
  base.report!.pipeline = pipelineTag(deps.cfg);
  base.sha256 = (await import("../lib/pipeline/run.ts")).fingerprint({ kind: "text", text: "cached review copy test claim" });
  base.review = { status: "requested", requestedAt: new Date().toISOString() };
  await deps.store.put(base);
  const a = await createInvestigation({ kind: "text", text: "cached review copy test claim" }, deps);
  ids.push(a.id);
  expect(a.cached).toBe(true);
  expect((await deps.store.get(a.id))?.review).toBeUndefined();
  await deps.store.put({ ...base, review: { status: "reviewed", requestedAt: base.createdAt, reviewedAt: base.createdAt, note: "Checked." } });
  const b = await createInvestigation({ kind: "text", text: "cached review copy test claim" }, deps);
  ids.push(b.id);
  expect((await deps.store.get(b.id))?.review?.status).toBe("reviewed");
});
