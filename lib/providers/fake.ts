import type { LlmProvider, LlmRequest, LlmResponse } from "./llm.ts";
import type { SearchHit, SearchProvider } from "./search.ts";

/**
 * Offline demo providers. The sources below are synthetic fixtures on reserved
 * ".example" domains. They are not real institutions and the report says so.
 */

type Fixture = {
  key: RegExp;
  claim: string;
  query: string;
  hits: (SearchHit & { stance: "supports" | "contradicts" | "context" })[];
  label: "supported" | "contradicted" | "misleading" | "inconclusive";
  summary: string;
  explanation: string;
  gaps: string[];
};

export const FIXTURES: Fixture[] = [
  {
    key: /registration.*(close|deadline)|close.*registration/i,
    claim: "Voter registration closes on 30 June at 5pm.",
    query: "voter registration deadline 30 June",
    label: "supported",
    summary: "An official notice gives the same deadline.",
    explanation:
      "The election authority's notice says registration closes on 30 June at 5pm. A second report repeats that date. We found nothing that disagrees.",
    gaps: ["We did not check whether the deadline was later extended."],
    hits: [
      {
        title: "Registration deadline notice",
        url: "https://elections.demo.example/notices/registration-deadline",
        snippet: "The register closes on 30 June at 5pm. Applications received after this time will not be processed for this election.",
        date: "2026-05-12",
        stance: "supports",
      },
      {
        title: "What to know before registering",
        url: "https://news.demo.example/registration-explainer",
        snippet: "Officials confirmed that registration ends on 30 June at 5pm and urged people to apply early.",
        date: "2026-05-14",
        stance: "supports",
      },
    ],
  },
  {
    key: /(polling|vote|voting).*(moved|postponed|cancel|friday|sunday)|election.*(moved|postponed|cancel)/i,
    claim: "Polling day has been moved to a different date.",
    query: "polling day moved to a new date announcement",
    label: "contradicted",
    summary: "The official calendar keeps the original polling date.",
    explanation:
      "The election authority published its calendar and the polling date has not changed. A fact-check of the same message says no such notice was issued. The message does not link to any official announcement.",
    gaps: ["We could not see where the message first appeared."],
    hits: [
      {
        title: "Official election calendar",
        url: "https://elections.demo.example/calendar",
        snippet: "Polling day remains Saturday 12 September. There has been no change to the election calendar.",
        date: "2026-06-01",
        stance: "contradicts",
      },
      {
        title: "Fact check: message about a new polling date",
        url: "https://factcheck.demo.example/polling-date-message",
        snippet: "A message claiming polling day was moved is false. The authority confirmed it issued no such notice.",
        date: "2026-06-03",
        stance: "contradicts",
      },
    ],
  },
  {
    key: /results?.*(whatsapp|telegram|announced (on|via|through))|(whatsapp|telegram).*results?/i,
    claim: "Official results will be announced on WhatsApp.",
    query: "election results announced on WhatsApp",
    label: "supported",
    summary: "Several posts repeat that results will come through WhatsApp.",
    explanation:
      "We found posts that say results will be sent on WhatsApp. None of them comes from the election authority or an established newsroom.",
    gaps: ["We found no official notice about how results will be announced."],
    hits: [
      {
        title: "Results coming on WhatsApp, says page",
        url: "https://social.demo.example/posts/results-whatsapp",
        snippet: "Results will be announced on WhatsApp this year, join the group to get them first.",
        date: "2026-06-02",
        stance: "supports",
      },
      {
        title: "Blog: how results will be shared",
        url: "https://blog.demo.example/2026/results-on-whatsapp",
        snippet: "Our sources say results will be announced through WhatsApp broadcast lists.",
        date: "2026-06-03",
        stance: "supports",
      },
    ],
  },];

const FALLBACK: Fixture = {
  key: /.*/,
  claim: "",
  query: "",
  label: "inconclusive",
  summary: "We could not find reliable sources that settle this.",
  explanation:
    "The sources we found do not address this claim directly. That does not make it true or false. Check the official election authority before you share it.",
  gaps: ["No official source speaking to this claim was found.", "Search results may be incomplete or out of date."],
  hits: [
    {
      title: "Where to find official election information",
      url: "https://elections.demo.example/help",
      snippet: "Official announcements are published on the election authority website and its verified channels.",
      date: "2026-04-20",
      stance: "context",
    },
  ],
};

function pick(text: string): Fixture {
  return FIXTURES.find((f) => f.key.test(text)) ?? FALLBACK;
}

function between(s: string, a: string, b: string): string {
  const i = s.indexOf(a);
  if (i < 0) return "";
  const j = s.indexOf(b, i + a.length);
  return s.slice(i + a.length, j < 0 ? undefined : j);
}

export class FakeLlm implements LlmProvider {
  async complete(req: LlmRequest): Promise<LlmResponse> {
    const tokens = Math.max(1, Math.ceil((req.system.length + req.user.length) / 40));
    if (req.system.includes("TASK:EXTRACT")) {
      const text = between(req.user, "<data>", "</data>");
      const f = pick(text);
      const claimText = f === FALLBACK ? text.slice(0, 160) : f.claim;
      const query = f === FALLBACK ? text.slice(0, 80) : f.query;
      return { text: JSON.stringify({ c: [{ t: claimText, q: query }] }), tokens };
    }
    // TASK:COMPARE: echo the stance from the fixture matching the claim text.
    const data = between(req.user, "<data>", "</data>");
    const f = pick(data);
    const refs = [...data.matchAll(/\[(e\d+)\] [^:\n]*: ([^\n]*)/g)].map((m) => ({ r: m[1], excerpt: m[2] }));
    const claimId = (data.match(/\{(c\d+)\}/) ?? [])[1] ?? "c1";
    // Match each retrieved row back to its fixture by excerpt text. Rows from the reference
    // registry follow the fixture's verdict, the way a model would read an official statement.
    const fallbackStance = f.label === "supported" ? "supports" : f.label === "contradicted" ? "contradicts" : "context";
    const stanceOf = (excerpt: string) =>
      f.hits.find((h) => h.snippet.includes(excerpt.slice(0, 40)) || excerpt.includes(h.snippet.slice(0, 40)))?.stance ?? fallbackStance;
    return {
      text: JSON.stringify({
        o: f.label,
        s: f.summary,
        x: f.explanation,
        c: [{ i: claimId, l: f.label, n: f.summary, e: refs.map(({ r, excerpt }) => ({ r, st: stanceOf(excerpt) })) }],
        g: f.gaps,
      }),
      tokens,
    };
  }
}

export class FakeSearch implements SearchProvider {
  async search(query: string, limit: number): Promise<SearchHit[]> {
    const f = pick(query);
    return f.hits.slice(0, limit).map(({ stance: _s, ...hit }) => hit);
  }
}

export async function fakeFetchPage(url: string): Promise<string> {
  void url;
  return "Polling day has been moved. Share this with everyone you know before it is too late.";
}

