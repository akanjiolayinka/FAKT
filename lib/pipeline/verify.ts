import type { Claim, ClaimResult, Evidence, Label, Report, Stance } from "../types.ts";
import type { Retrieved } from "./retrieve.ts";

const LABELS: Label[] = ["supported", "contradicted", "misleading", "inconclusive", "review"];
const STANCES: Stance[] = ["supports", "contradicts", "context"];
/** The prompt asks for "backs" / "refutes" (clearer to the model about direction); older words still count. */
const STANCE_WORDS: Record<string, Stance> = { backs: "supports", refutes: "contradicts", supports: "supports", contradicts: "contradicts", context: "context" };
function stanceOf(v: unknown): Stance {
  return typeof v === "string" && Object.hasOwn(STANCE_WORDS, v) ? STANCE_WORDS[v] : "context";
}

const isLabel = (v: unknown): v is Label => typeof v === "string" && (LABELS as string[]).includes(v);
const isStance = (v: unknown): v is Stance => typeof v === "string" && (STANCES as string[]).includes(v);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

export class BadModelOutput extends Error {}

/** The overall label can never claim more than the per-claim labels support. */
export function combineOverall(proposed: Label, labels: Label[], totalEvidence: number): Label {
  let overall = proposed;
  if (overall === "supported" && !labels.includes("supported")) overall = "inconclusive";
  if (overall === "contradicted" && !labels.includes("contradicted")) overall = "inconclusive";
  if ((overall === "misleading" || overall === "review") && totalEvidence === 0) overall = "inconclusive";
  if (overall === "misleading" && !labels.includes("misleading")) overall = "inconclusive"; // a mix of supported and contradicted is restored just below
  if (labels.includes("supported") && labels.includes("contradicted")) overall = "misleading";
  if (overall === "supported" && labels.includes("misleading")) overall = "misleading";
  if (overall === "contradicted" && labels.includes("misleading") && !labels.includes("contradicted")) overall = "misleading";
  if (overall === "inconclusive" && labels.includes("misleading") && proposed !== "inconclusive") overall = "misleading";
  return overall;
}

export function inconclusiveReport(reason: string, claims: Claim[], now = new Date()): Report {
  return {
    label: "inconclusive",
    summary: "We could not reach a reliable conclusion.",
    explanation: `${reason} Please check the official election authority before you share this.`,
    perClaim: claims.map((c) => ({ claimId: c.id, label: "inconclusive" as Label, note: "Not enough reliable evidence.", evidence: [] })),
    gaps: ["No evidence was reviewed for this result."],
    checkedAt: now.toISOString(),
  };
}

/**
 * Turns the model's JSON into a Report. Every evidence row is rebuilt from what we actually
 * retrieved, so a source the model made up cannot appear. Labels are checked against stances,
 * and unverified summary/explanation prose is replaced if the verdict is downgraded.
 */
export function buildReport(raw: string, claims: Claim[], retrieved: Retrieved[], now = new Date()): Report {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < start) throw new BadModelOutput("no_json");
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(raw.slice(start, end + 1));
  } catch {
    throw new BadModelOutput("bad_json");
  }
  if (!Array.isArray(obj.c)) throw new BadModelOutput("bad_shape");

  const byRef = new Map(retrieved.map((r) => [r.ref, r]));
  // Models sometimes cite an official fact by its heading instead of its ref. Accept that only when the
  // claim has exactly one official fact, so the citation still points at something we retrieved.
  const referenceByName = (cited: string, claimId: string) => {
    if (!/^\s*\[?\s*official reference\s*\]?\s*$/i.test(cited)) return undefined;
    const refs = retrieved.filter((r) => r.claimId === claimId && r.reference);
    return refs.length === 1 ? refs[0] : undefined;
  };
  const perClaim: ClaimResult[] = [];
  let droppedCitations = false;

  for (const claim of claims) {
    const item = (obj.c as Record<string, unknown>[]).find((x) => x && x.i === claim.id);
    const evidence: Evidence[] = [];
    const used = new Set<string>();
    if (item && Array.isArray(item.e)) {
      for (const e of item.e as Record<string, unknown>[]) {
        const r = typeof e?.r === "string" ? (byRef.get(e.r) ?? referenceByName(e.r, claim.id)) : undefined;
        if (!r || r.claimId !== claim.id || used.has(r.ref)) {
          droppedCitations = true;
          continue; // drop citations we never retrieved
        }
        used.add(r.ref);
        evidence.push({
          claimId: claim.id,
          source: r.source,
          url: r.url,
          date: r.date,
          excerpt: r.excerpt,
          stance: stanceOf(e.st),
          ...(r.reference ? { reference: true } : {}),
        });
      }
    }
    let label: Label = item && isLabel(item.l) ? item.l : "inconclusive";
    let note = str(item?.n, 200);
    const has = (s: Stance) => evidence.some((e) => e.stance === s);
    const lacksEvidence =
      (label === "supported" && !has("supports")) ||
      (label === "contradicted" && !has("contradicts")) ||
      ((label === "misleading" || label === "review") && evidence.length === 0);
    if (lacksEvidence) {
      label = "inconclusive";
      note = "The evidence we could verify does not settle this.";
    }
    perClaim.push({ claimId: claim.id, label, note: note || "No note.", evidence });
  }

  const originalOverall: Label = isLabel(obj.o) ? obj.o : "inconclusive";
  const totalVerifiedEvidence = perClaim.reduce((n, p) => n + p.evidence.length, 0);
  const overall = combineOverall(originalOverall, perClaim.map((p) => p.label), totalVerifiedEvidence);

  let summary = str(obj.s, 200);
  let explanation = str(obj.x, 700);
  if (!summary || !explanation) throw new BadModelOutput("missing_text");
  const gaps = (Array.isArray(obj.g) ? obj.g : []).map((g) => str(g, 200)).filter(Boolean).slice(0, 4);

  // Never keep unverified model prose when citation verification downgraded the verdict to inconclusive.
  if (overall === "inconclusive" && originalOverall !== "inconclusive") {
    summary = "We could not verify enough sources to settle this claim.";
    explanation =
      "The sources we retrieved did not directly back up the initial assessment, so this result is marked inconclusive. Check the official election authority before you share this.";
    if (droppedCitations && gaps.length < 4) {
      gaps.push("Some cited sources could not be verified against what we retrieved.");
    }
  }

  return { label: overall, summary, explanation, perClaim, gaps, checkedAt: now.toISOString() };
}
