import type { ClaimResult, Evidence, Report } from "../types.ts";
import { siteOf } from "./weigh.ts";

/**
 * The model writes the summary, explanation and per-claim notes, but only the evidence it cited is
 * shown. If that prose speaks of "multiple sources" while the reader sees one, it overstates the
 * evidence. This check is plain code, run after weighing: any sentence that claims more than one
 * source is replaced with a fixed sentence built from what is actually shown. The rest is kept.
 */

const QUANTIFIER = String.raw`(?:multiple|several|many|various|numerous|other|different|independent|a (?:number|range|variety|host) of|a few|two or more|both|all (?:the|these|of the)?)`;
const SOURCE_NOUN = String.raw`(?:sources|reports|outlets|sites|websites|articles|publications|news ?(?:sites|outlets|reports|organi[sz]ations)|media(?: outlets| reports)?|newspapers|fact-?checkers|organi[sz]ations|accounts|references)`;
const AGREE_VERB = String.raw`(?:confirm|confirmed|echo|echoed|agree|agreed|corroborate|corroborated|repeat|repeated|back|backed|support|supported|report|reported|say|said|show|showed|state|stated|indicate|indicated|align|concur|verify|verified|point)`;

const PLURAL_PATTERNS: RegExp[] = [
  // "multiple sources", "several news reports", "a number of independent outlets"
  new RegExp(String.raw`\b${QUANTIFIER}\s+(?:[a-z-]+\s+){0,2}${SOURCE_NOUN}\b`, "i"),
  // "sources confirm", "reports echo this", "outlets agree"
  new RegExp(String.raw`\b${SOURCE_NOUN}\s+(?:also\s+|all\s+|widely\s+|consistently\s+)?${AGREE_VERB}\b`, "i"),
  // "widely reported", "widely covered"
  /\bwidely\s+(?:reported|covered|confirmed|cited|shared in the news)\b/i,
  // "across sources", "among the sources", "consensus"
  /\b(?:across|among)\s+(?:the\s+)?(?:sources|reports|outlets)\b/i,
  /\bconsensus\b/i,
];

export function claimsPlurality(sentence: string): boolean {
  return PLURAL_PATTERNS.some((re) => re.test(sentence));
}

/** Distinct sites among the shown evidence. A curated reference fact counts as its issuer's site. */
function shownSources(evidence: Evidence[]): string[] {
  const names = new Map<string, string>();
  for (const e of evidence) {
    const key = siteOf(e.url); // same rule as the "independent sites" count on the report
    if (!names.has(key)) names.set(key, e.source);
  }
  return [...names.values()];
}

function honestSentence(sources: string[]): string {
  if (sources.length === 0) return "No source we could verify is shown for this.";
  const name = sources[0].replace(/\s+/g, " ").trim().slice(0, 120);
  return `The evidence shown here comes from one source: ${name}.`;
}

function splitSentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).filter(Boolean);
}

/** Replaces sentences that claim several sources when fewer than two are shown. Returns the text unchanged otherwise. */
export function limitPlurality(text: string, sources: string[]): string {
  if (sources.length >= 2 || !text) return text;
  const out: string[] = [];
  let replaced = false;
  for (const s of splitSentences(text)) {
    if (!claimsPlurality(s)) {
      out.push(s);
      continue;
    }
    if (!replaced) out.push(honestSentence(sources)); // one honest sentence is enough, even if several overstate
    replaced = true;
  }
  return replaced ? out.join(" ") : text;
}

/** Applies limitPlurality to the summary and explanation (all shown evidence) and to each claim's note (its own evidence). */
export function enforceSourceCount(report: Report): Report {
  const all = shownSources(report.perClaim.flatMap((p) => p.evidence));
  const perClaim: ClaimResult[] = report.perClaim.map((p) => {
    const note = limitPlurality(p.note, shownSources(p.evidence));
    return note === p.note ? p : { ...p, note };
  });
  return {
    ...report,
    summary: limitPlurality(report.summary, all),
    explanation: limitPlurality(report.explanation, all),
    perClaim,
  };
}
