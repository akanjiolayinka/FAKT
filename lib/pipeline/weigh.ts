import type { ClaimResult, Evidence, Label, Report, Strength, Tier, Weighing } from "../types.ts";
import { combineOverall } from "./verify.ts";

/**
 * Deterministic evidence weighing. The model only says which way each retrieved source points.
 * This file decides how much each source counts and whether the evidence is enough for the label.
 * Every number here is shown on the /method page, so keep it simple enough to explain.
 */

export const TIERS: { tier: Tier; authority: number; name: string; weight: number; examples: string }[] = [
  { tier: "official", authority: 5, name: "Official or government", weight: 1, examples: "Government sites (.gov and similar) and curated reference facts" },
  { tier: "electoral", authority: 4, name: "Election body or fact-checker", weight: 0.9, examples: "INEC, Africa Check, Dubawa, Full Fact" },
  { tier: "news", authority: 3, name: "Established newsroom or university", weight: 0.7, examples: "Reuters, AP, BBC, Premium Times, Channels TV" },
  { tier: "outlet", authority: 2, name: "Known outlet", weight: 0.5, examples: "Smaller outlets on our watch list" },
  { tier: "other", authority: 1, name: "Unrated website", weight: 0.25, examples: "Any site we have not rated" },
  { tier: "social", authority: 0, name: "Social media or blog", weight: 0.1, examples: "Facebook, X, TikTok, WhatsApp, Blogspot" },
];

export const RECENCY: { maxDays: number; factor: number; text: string }[] = [
  { maxDays: 90, factor: 1, text: "Published in the last 3 months" },
  { maxDays: 365, factor: 0.85, text: "In the last year" },
  { maxDays: 365 * 3, factor: 0.65, text: "In the last 3 years" },
  { maxDays: Infinity, factor: 0.5, text: "Older" },
];
export const UNDATED_FACTOR = 0.8;
export const FUTURE_FACTOR = 0.5;
export const REPEAT_SITE_FACTOR = 0.5;

/** Thresholds for strength. "Strong" needs agreement from at least two independent sites, one of them high tier. */
export const RULES = {
  strong: { min: 1.6, maxOpposing: 0.3, independent: 2, topAuthority: 4 },
  moderate: { min: 0.9, maxOpposing: 0.5, independent: 1, topAuthority: 3 },
};

const byAuthority = new Map(TIERS.map((t) => [t.authority, t]));
const byTier = new Map(TIERS.map((t) => [t.tier, t]));

export function tierFor(authority: number): Tier {
  return (byAuthority.get(Math.max(0, Math.min(5, Math.round(authority)))) ?? TIERS[4]).tier;
}

export function tierName(tier: Tier): string {
  return byTier.get(tier)?.name ?? "Unrated website";
}

export function recencyFactor(date: string | undefined, now: Date): number {
  if (!date) return UNDATED_FACTOR;
  const t = new Date(date).getTime();
  if (!Number.isFinite(t)) return UNDATED_FACTOR;
  const days = (now.getTime() - t) / 86_400_000;
  if (days < -2) return FUTURE_FACTOR; // dated in the future: treat with suspicion
  return (RECENCY.find((r) => days <= r.maxDays) ?? RECENCY[RECENCY.length - 1]).factor;
}

const SECOND_LEVEL = /^(co|com|gov|org|net|edu|ac|go|or|ne)$/;

/** The site a URL belongs to, so ten pages from one site count as one voice. */
export function siteOf(url: string): string {
  try {
    const parts = new URL(url).hostname.toLowerCase().replace(/\.+$/, "").split(".");
    if (parts.length <= 2) return parts.join(".");
    // Reserved demo domains (RFC 2606): treat each demo host as its own site.
    if (parts[parts.length - 1] === "example") return parts.slice(-3).join(".");
    const take = SECOND_LEVEL.test(parts[parts.length - 2]) && parts[parts.length - 1].length === 2 ? 3 : 2;
    return parts.slice(-take).join(".");
  } catch {
    return url;
  }
}

const round = (n: number) => Math.round(n * 100) / 100;

function strengthOf(dominant: number, opposing: number, independent: number, topAuthority: number): Strength {
  if (dominant <= 0) return "none";
  const s = RULES.strong;
  if (dominant >= s.min && opposing <= s.maxOpposing * dominant && independent >= s.independent && topAuthority >= s.topAuthority) return "strong";
  const m = RULES.moderate;
  if (dominant >= m.min && opposing <= m.maxOpposing * dominant && independent >= m.independent && topAuthority >= m.topAuthority) return "moderate";
  return "limited";
}

/** Adds tier and weight to each evidence row and works out the balance for one claim. */
export function weighClaim(evidence: Evidence[], authorityByUrl: Map<string, number>, now: Date): { evidence: Evidence[]; weighing: Weighing } {
  const seenSites = new Map<string, number>();
  let topAuthority = -1;
  const sums = { supports: 0, contradicts: 0, context: 0 };
  const sitesFor = { supports: new Set<string>(), contradicts: new Set<string>() };
  const authFor = { supports: -1, contradicts: -1 };

  const weighted = evidence.map((e) => {
    const authority = authorityByUrl.get(e.url) ?? 1;
    const tier = tierFor(authority);
    const site = siteOf(e.url);
    const repeats = seenSites.get(site) ?? 0;
    seenSites.set(site, repeats + 1);
    const w = round((byTier.get(tier)?.weight ?? 0.25) * recencyFactor(e.date, now) * (repeats > 0 ? REPEAT_SITE_FACTOR : 1));
    sums[e.stance] += w;
    if (e.stance !== "context") {
      sitesFor[e.stance].add(site);
      authFor[e.stance] = Math.max(authFor[e.stance], authority);
    }
    topAuthority = Math.max(topAuthority, authority);
    return { ...e, tier, weight: w };
  });

  const leaning = sums.supports >= sums.contradicts ? "supports" : "contradicts";
  const other = leaning === "supports" ? "contradicts" : "supports";
  const strength = strengthOf(sums[leaning], sums[other], sitesFor[leaning].size, authFor[leaning]);

  return {
    evidence: weighted,
    weighing: {
      support: round(sums.supports),
      contradict: round(sums.contradicts),
      context: round(sums.context),
      independent: seenSites.size,
      topTier: topAuthority >= 0 ? tierFor(topAuthority) : undefined,
      strength,
    },
  };
}

/** The rule-based check on a label the model proposed. Returns the label the evidence can carry. */
export function settleLabel(label: Label, w: Weighing): { label: Label; reason?: string } {
  if (label === "supported" || label === "contradicted") {
    const mine = label === "supported" ? w.support : w.contradict;
    const theirs = label === "supported" ? w.contradict : w.support;
    if (mine <= 0) return { label: "inconclusive", reason: "No verified source points this way." };
    if (theirs >= mine) {
      return theirs > 0
        ? { label: "misleading", reason: "Sources of similar weight disagree with each other." }
        : { label: "inconclusive", reason: "The evidence is evenly balanced." };
    }
    if (w.strength === "limited" || w.strength === "none") {
      return { label: "inconclusive", reason: "Only low-weight or few sources point this way, which is not enough to decide." };
    }
  }
  // "Missing context" needs a source that disagrees or adds context; if every cited source backs the claim, the label does not fit.
  if (label === "misleading" && w.support > 0 && w.contradict <= 0 && w.context <= 0) {
    return { label: "inconclusive", reason: "The sources the analysis cited all back the claim, which does not fit a \"missing context\" answer." };
  }
  return { label };
}

const STRENGTH_ORDER: Strength[] = ["none", "limited", "moderate", "strong"];

/**
 * Applies weights and rules to a report the model drafted. The model's label stands only if the
 * weighed evidence can carry it. Downgrades are recorded on the claim so the report can show them.
 */
export function applyWeights(report: Report, authorityByUrl: Map<string, number>, now = new Date()): Report {
  const perClaim: ClaimResult[] = report.perClaim.map((pc) => {
    const { evidence, weighing } = weighClaim(pc.evidence, authorityByUrl, now);
    const settled = settleLabel(pc.label, weighing);
    if (settled.label !== pc.label) {
      weighing.adjusted = { from: pc.label, reason: settled.reason ?? "" };
      return { ...pc, label: settled.label, note: settled.reason ?? pc.note, evidence, weighing };
    }
    return { ...pc, evidence, weighing };
  });

  const changed = perClaim.some((p) => p.weighing?.adjusted);
  const total = perClaim.reduce((n, p) => n + p.evidence.length, 0);
  const label = changed ? combineOverall(report.label, perClaim.map((p) => p.label), total) : report.label;

  const deciding = perClaim.filter((p) => p.label === label);
  const leaned = perClaim.some((p) => (p.weighing?.support ?? 0) + (p.weighing?.contradict ?? 0) > 0);
  const strength: Strength =
    label === "inconclusive" || deciding.length === 0
      ? leaned ? "limited" : "none"
      : deciding.reduce<Strength>((min, p) => {
          const s = p.weighing?.strength ?? "none";
          return STRENGTH_ORDER.indexOf(s) < STRENGTH_ORDER.indexOf(min) ? s : min;
        }, "strong");

  let { summary, explanation } = report;
  const gaps = [...report.gaps];
  if (label !== report.label) {
    summary =
      label === "misleading"
        ? "The sources disagree, so this needs more context."
        : "The evidence we found is not strong enough to settle this.";
    explanation =
      label === "misleading"
        ? "Some sources we verified back parts of this, others go against it. Read each source below and check the official election authority before you share it."
        : "We found some sources, but after weighing who published them, how recent they are and whether they are independent, they do not settle the claim. Check the official election authority before you share it.";
    if (gaps.length < 5) gaps.push("The first assessment was changed after weighing the sources.");
  }

  return { ...report, label, summary, explanation, perClaim, gaps, strength };
}
