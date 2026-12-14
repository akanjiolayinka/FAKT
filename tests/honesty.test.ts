import { test, expect } from "bun:test";
import type { LlmProvider, LlmRequest } from "../lib/providers/llm.ts";
import type { SearchProvider } from "../lib/providers/search.ts";
import { getConfig } from "../lib/config.ts";
import { SpendCap } from "../lib/security/ratelimit.ts";
import { MemoryStore } from "../lib/store.ts";
import { createInvestigation, runInvestigation, type Deps } from "../lib/pipeline/run.ts";
import { claimsPlurality, enforceSourceCount, limitPlurality } from "../lib/pipeline/honesty.ts";
import type { Report } from "../lib/types.ts";

const CLAIM = "Nigeria's next general election will hold in 2027, INEC has announced the date.";

/** Eight unrelated-ish web hits: the model sees the top ones but cites none of them. */
const search: SearchProvider = {
  async search(_q: string, limit: number) {
    return Array.from({ length: 8 }, (_, i) => ({
      title: `Election story ${i + 1}`,
      url: `https://news${i + 1}.demo.example/story`,
      snippet: `Commentators discuss the 2027 general election timetable in Nigeria, part ${i + 1}.`,
      date: "2026-11-01",
    })).slice(0, limit);
  },
};

function llm(calls: string[]): LlmProvider {
  return {
    async complete(req: LlmRequest) {
      calls.push(req.system.split("\n")[0]);
      if (req.system.startsWith("TASK:EXTRACT")) {
        return { text: JSON.stringify({ c: [{ t: CLAIM, q: "Nigeria 2027 general election date INEC" }] }), tokens: 10 };
      }
      const ref = /\[(e\d+)\][^\n]*official reference/.exec(req.user)?.[1] ?? "e0";
      return {
        text: JSON.stringify({
          o: "supported",
          s: "INEC has set the general election for January 2027.",
          x: "INEC's calendar lists the presidential and National Assembly election for January 16, 2027. Multiple sources echo this schedule. The date can still change if INEC revises it.",
          c: [{ i: "c1", l: "supported", n: "Several reports confirm the 2027 date.", e: [{ r: ref, st: "backs" }] }],
          g: ["We did not check state-level dates."],
        }),
        tokens: 20,
      };
    },
  };
}

test("run: explanation and notes cannot claim several sources when only one is shown", async () => {
  const calls: string[] = [];
  const d: Deps = {
    llm: llm(calls),
    search,
    fetchPage: async () => "",
    store: new MemoryStore(),
    cfg: getConfig(),
    cap: new SpendCap(1_000_000),
    demo: false, // the real INEC reference fact is live-mode only
  };
  const { id } = await createInvestigation({ kind: "text", text: CLAIM }, d);
  await runInvestigation(id, d);
  const r = (await d.store.get(id))!.report!;

  expect(calls).toEqual(["TASK:EXTRACT", "TASK:COMPARE"]); // still two model calls
  const ev = r.perClaim[0].evidence;
  expect(ev).toHaveLength(1);
  expect(ev[0].reference).toBe(true);

  expect(r.explanation).not.toMatch(/multiple sources/i);
  expect(r.explanation).toContain("The evidence shown here comes from one source: Independent National Electoral Commission (INEC).");
  // The rest of the model text stays.
  expect(r.explanation).toContain("INEC's calendar lists the presidential and National Assembly election for January 16, 2027.");
  expect(r.explanation).toContain("The date can still change if INEC revises it.");
  expect(r.perClaim[0].note).not.toMatch(/several reports/i);
  expect(r.perClaim[0].note).toBe("The evidence shown here comes from one source: Independent National Electoral Commission (INEC).");
});

test("claimsPlurality: catches common ways of saying 'many sources'", () => {
  for (const s of [
    "Multiple sources echo this schedule.",
    "Several news reports say the same.",
    "Sources confirm the date.",
    "Reports agree on the timetable.",
    "This was widely reported.",
    "A number of independent outlets carried it.",
    "There is a consensus on the date.",
  ]) {
    expect(claimsPlurality(s)).toBe(true);
  }
  for (const s of ["INEC set the date.", "One source backs this.", "The source confirms the date.", "A second report repeats that date."]) {
    expect(claimsPlurality(s)).toBe(false);
  }
});

test("limitPlurality: leaves text alone when two or more sources are shown, and writes one honest sentence otherwise", () => {
  const text = "Multiple sources agree. Many outlets repeat it. INEC confirms.";
  expect(limitPlurality(text, ["a", "b"])).toBe(text);
  expect(limitPlurality(text, ["INEC"])).toBe("The evidence shown here comes from one source: INEC. INEC confirms.");
  expect(limitPlurality(text, [])).toBe("No source we could verify is shown for this. INEC confirms.");
});

test("enforceSourceCount: counts sites, so two pages from one site are still one source", () => {
  const ev = (url: string) => ({ claimId: "c1", source: "news.demo.example", url, excerpt: "x", stance: "supports" as const });
  const report: Report = {
    label: "supported",
    summary: "Several sources back this.",
    explanation: "Many reports say so. That is all.",
    perClaim: [{ claimId: "c1", label: "supported", note: "ok", evidence: [ev("https://news.demo.example/a"), ev("https://news.demo.example/b")] }],
    gaps: [],
    checkedAt: "2026-12-14T00:00:00.000Z",
  };
  const out = enforceSourceCount(report);
  expect(out.summary).toBe("The evidence shown here comes from one source: news.demo.example.");
  expect(out.explanation).toBe("The evidence shown here comes from one source: news.demo.example. That is all.");
});
