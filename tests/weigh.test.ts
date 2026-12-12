import { test, expect } from "bun:test";
import { applyWeights, recencyFactor, settleLabel, siteOf, tierFor, weighClaim } from "../lib/pipeline/weigh.ts";
import { findSignals } from "../lib/pipeline/signals.ts";
import { matchReferences, REFERENCE_FACTS } from "../lib/facts/registry.ts";
import { retrieveEvidence } from "../lib/pipeline/retrieve.ts";
import type { Evidence, Report } from "../lib/types.ts";

const now = new Date("2026-06-10T00:00:00Z");
const ev = (url: string, stance: Evidence["stance"], date = "2026-06-01"): Evidence => ({ claimId: "c1", source: url, url, date, excerpt: "x", stance });

test("tiers come from authority, recency is stepped, and future dates are distrusted", () => {
  expect(tierFor(5)).toBe("official");
  expect(tierFor(0)).toBe("social");
  expect(recencyFactor("2026-06-01", now)).toBe(1);
  expect(recencyFactor("2025-09-01", now)).toBe(0.85);
  expect(recencyFactor(undefined, now)).toBe(0.8);
  expect(recencyFactor("2027-01-01", now)).toBe(0.5);
});

test("pages from one site count as one voice", () => {
  expect(siteOf("https://www.bbc.co.uk/news/1")).toBe("bbc.co.uk");
  expect(siteOf("https://news.bbc.co.uk/x")).toBe("bbc.co.uk");
  expect(siteOf("https://a.inecnigeria.org/x")).toBe("inecnigeria.org");
  const auth = new Map([["https://a.example.com/1", 3], ["https://b.example.com/2", 3]]);
  const { weighing, evidence } = weighClaim([ev("https://a.example.com/1", "supports"), ev("https://b.example.com/2", "supports")], auth, now);
  expect(weighing.independent).toBe(1);
  expect(evidence[1].weight).toBe(evidence[0].weight! / 2);
});

test("two independent high-tier sources make strong evidence; social posts alone do not", () => {
  const strongAuth = new Map([["https://inecnigeria.org/a", 4], ["https://reuters.com/b", 3], ["https://gov.example.gov/c", 5]]);
  const strong = weighClaim(
    [ev("https://inecnigeria.org/a", "supports"), ev("https://reuters.com/b", "supports"), ev("https://gov.example.gov/c", "supports")],
    strongAuth,
    now,
  );
  expect(strong.weighing.strength).toBe("strong");

  const socialAuth = new Map([["https://facebook.com/1", 0], ["https://x.com/2", 0], ["https://tiktok.com/3", 0]]);
  const weak = weighClaim([ev("https://facebook.com/1", "supports"), ev("https://x.com/2", "supports"), ev("https://tiktok.com/3", "supports")], socialAuth, now);
  expect(weak.weighing.strength).toBe("limited");
  expect(settleLabel("supported", weak.weighing).label).toBe("inconclusive");
});

test("the model's label is overruled when the weighed evidence cannot carry it", () => {
  const auth = new Map([["https://inecnigeria.org/a", 4], ["https://reuters.com/b", 3]]);
  const report: Report = {
    label: "supported",
    summary: "s",
    explanation: "x",
    gaps: [],
    checkedAt: now.toISOString(),
    perClaim: [{ claimId: "c1", label: "supported", note: "n", evidence: [ev("https://inecnigeria.org/a", "contradicts"), ev("https://reuters.com/b", "supports")] }],
  };
  const out = applyWeights(report, auth, now);
  expect(out.label).toBe("misleading");
  expect(out.perClaim[0].weighing?.adjusted?.from).toBe("supported");
  expect(out.summary).not.toBe("s");
  expect(out.strength).toBeDefined();
});

test("a well-sourced label stands and gets a strength", () => {
  const auth = new Map([["https://inecnigeria.org/a", 4], ["https://africacheck.org/b", 4]]);
  const report: Report = {
    label: "contradicted",
    summary: "s",
    explanation: "x",
    gaps: [],
    checkedAt: now.toISOString(),
    perClaim: [{ claimId: "c1", label: "contradicted", note: "n", evidence: [ev("https://inecnigeria.org/a", "contradicts"), ev("https://africacheck.org/b", "contradicts")] }],
  };
  const out = applyWeights(report, auth, now);
  expect(out.label).toBe("contradicted");
  expect(out.strength).toBe("strong");
  expect(out.summary).toBe("s");
  expect(out.perClaim[0].evidence.every((e) => e.tier && typeof e.weight === "number")).toBe(true);
});

test("reference facts match by keywords, respect demo mode, and are added once as official sources", async () => {
  expect(matchReferences("Polling day has been moved to Friday", true).map((f) => f.id)).toContain("demo-timetable");
  expect(matchReferences("Polling day has been moved to Friday", false)).toEqual([]);
  expect(matchReferences("A candidate owns printing companies", true)).toEqual([]);
  const search = { search: async () => [] };
  const { items } = await retrieveEvidence(search, [{ id: "c1", text: "Polling day moved to Friday", query: "q" }], {
    perClaim: 4,
    excerptChars: 300,
    demo: true,
    references: REFERENCE_FACTS,
  });
  expect(items.length).toBe(1);
  expect(items[0].reference).toBe(true);
  expect(items[0].authority).toBe(5);
});

test("warning signs are found by pattern, and calm sourced text has none of the loud ones", () => {
  const loud = findSignals("URGENT!!! POLLING DAY HAS BEEN MOVED. Share with everyone before it's deleted. Sources say so.").map((s) => s.id);
  expect(loud).toEqual(expect.arrayContaining(["urgency", "share", "shouting", "exclaim", "vague", "nosource"]));
  const calm = findSignals("The commission announced the timetable on its official website: https://example.org/notice").map((s) => s.id);
  expect(calm).toEqual([]);
});

test("misleading needs a source that disagrees or adds context", () => {
  const allSupport = { support: 2.3, contradict: 0, context: 0, independent: 3, strength: "strong" as const };
  const s = settleLabel("misleading", allSupport);
  expect(s.label).toBe("inconclusive");
  expect(s.reason).toContain("all back the claim");
  expect(settleLabel("misleading", { ...allSupport, contradict: 0.8 }).label).toBe("misleading");
  expect(settleLabel("misleading", { ...allSupport, support: 0, context: 1 }).label).toBe("misleading");
  // With no evidence at all, misleading is left to the existing "no evidence" handling upstream.
  expect(settleLabel("misleading", { support: 0, contradict: 0, context: 0, independent: 0, strength: "none" }).label).toBe("misleading");
});

test("an overall 'misleading' must be backed by a misleading claim or by claims that disagree", async () => {
  const { combineOverall } = await import("../lib/pipeline/verify.ts");
  expect(combineOverall("misleading", ["inconclusive"], 3)).toBe("inconclusive");
  expect(combineOverall("misleading", ["misleading"], 3)).toBe("misleading");
  expect(combineOverall("misleading", ["supported", "contradicted"], 3)).toBe("misleading");
  expect(combineOverall("inconclusive", ["supported", "contradicted"], 3)).toBe("misleading");
});
