import { terms } from "../pipeline/rank.ts";

/**
 * Curated reference facts: short statements copied from an official publication, with the
 * link, the issuer and the date a person last checked it. They are matched to claims by plain
 * keyword overlap (no AI) and offered to the comparison step as top-tier evidence.
 *
 * Rules for adding an entry:
 * - Copy the wording from the official page. Do not paraphrase or add numbers that are not there.
 * - Set `reviewed` to the day you opened the page and confirmed it still says this.
 * - Real entries must use the real official URL. Demo entries use ".example" domains and `demo: true`.
 */
export type ReferenceFact = {
  id: string;
  issuer: string;
  url: string;
  statement: string;
  published?: string;
  reviewed: string;
  keywords: string[];
  demo: boolean;
};

export const REFERENCE_FACTS: ReferenceFact[] = [
  {
    id: "demo-timetable",
    issuer: "Election authority (demo)",
    url: "https://elections.demo.example/timetable",
    statement: "The published timetable fixes polling day for Saturday 12 September. Any change is announced on this page first.",
    published: "2026-03-02",
    reviewed: "2026-06-01",
    keywords: ["polling", "day", "date", "moved", "postponed", "election", "vote"],
    demo: true,
  },
  {
    id: "demo-registration",
    issuer: "Election authority (demo)",
    url: "https://elections.demo.example/register",
    statement: "Continuous voter registration closes on 30 June at 5pm for this election.",
    published: "2026-05-10",
    reviewed: "2026-06-01",
    keywords: ["registration", "register", "voter", "closes", "deadline", "june"],
    demo: true,
  },
];

const MIN_OVERLAP = 2;

/** Reference facts whose keywords overlap the claim text. Demo entries only in demo mode, real ones only in live mode. */
export function matchReferences(claimText: string, demo: boolean, facts: ReferenceFact[] = REFERENCE_FACTS, limit = 1): ReferenceFact[] {
  const words = new Set(terms(claimText));
  return facts
    .filter((f) => f.demo === demo)
    .map((f) => ({ f, n: f.keywords.filter((k) => words.has(k)).length }))
    .filter((x) => x.n >= MIN_OVERLAP)
    .sort((a, b) => b.n - a.n)
    .slice(0, limit)
    .map((x) => x.f);
}
