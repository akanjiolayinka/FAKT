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
  // Real entries: copied word for word from inecnigeria.org on 2026-12-12 (table cells joined with " — ").
  // Re-verified against the live pages on 2026-12-13 with `bun run facts:verify`.
  // Re-open each URL and update `reviewed` before relying on it; INEC can revise its calendar.
  {
    id: "inec-2027-presidential-date",
    issuer: "Independent National Electoral Commission (INEC)",
    url: "https://inecnigeria.org/elections/calendar",
    statement: "Presidential / National Assembly Election — Nationwide (36 States & FCT) — General Election — January 16, 2027 — Upcoming",
    reviewed: "2026-12-13",
    keywords: ["presidential", "president", "national", "assembly", "general", "election", "january", "2027", "postponed", "moved", "rescheduled", "shifted"],
    demo: false,
  },
  {
    id: "inec-2027-governorship-date",
    issuer: "Independent National Electoral Commission (INEC)",
    url: "https://inecnigeria.org/elections/calendar",
    statement: "Governorship / State House Of Assembly Election — Participating States & State Constituencies — Governorship — February 6, 2027 — Upcoming",
    reviewed: "2026-12-13",
    keywords: ["governorship", "governor", "governors", "gubernatorial", "state", "house", "february", "2027"],
    demo: false,
  },
  {
    id: "inec-voting-hours",
    issuer: "Independent National Electoral Commission (INEC)",
    url: "https://inecnigeria.org/elections/calendar",
    statement: "Accreditation and voting proceed simultaneously from 8:30 AM to 2:30 PM on scheduled election days.",
    reviewed: "2026-12-13",
    keywords: ["accreditation", "voting", "polls", "polling", "close", "closes", "opens", "hours", "time", "6pm", "5pm", "4pm", "3pm", "extended"],
    demo: false,
  },
  {
    id: "inec-pvc-bvas",
    issuer: "Independent National Electoral Commission (INEC)",
    url: "https://inecnigeria.org/elections/calendar",
    statement: "All voters must present their Permanent Voter Card (PVC) for verification via the Bimodal Voter Accreditation System (BVAS).",
    reviewed: "2026-12-13",
    keywords: ["pvc", "pvcs", "permanent", "card", "bvas", "without", "nin", "identification", "vote", "verification"],
    demo: false,
  },
  {
    id: "inec-cvr-ended",
    issuer: "Independent National Electoral Commission (INEC)",
    url: "https://cvr.inecnigeria.org/",
    statement: "The Continuous Voter Registration (CVR) exercise has ended. Thank you for your participation. Please expect an email notification once administrative processes are completed, and follow the INEC Website for official updates. As a registered voter, you can still get a downloadable PVC and find your polling unit.",
    reviewed: "2026-12-13",
    keywords: ["registration", "register", "registered", "cvr", "continuous", "voter", "voters", "still", "open", "ended", "closed", "deadline", "extended"],
    demo: false,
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
