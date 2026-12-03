import type { Claim, Evidence } from "../types.ts";
import type { SearchProvider } from "../providers/search.ts";
import { logEvent, safeErrorCode } from "../log.ts";
import { authorityScore, canonicalUrl, hostOf, pickExcerpt, terms } from "./rank.ts";

export type Retrieved = Evidence & { ref: string; authority: number };
export type RetrieveResult = { items: Retrieved[]; searchFailed: boolean };

/** Searches for each claim, ranks by authority then search order, and keeps a short excerpt per source. */
export async function retrieveEvidence(
  search: SearchProvider,
  claims: Claim[],
  opts: { perClaim: number; excerptChars: number; investigationId?: string },
): Promise<RetrieveResult> {
  const out: Retrieved[] = [];
  let n = 0;
  let failures = 0;
  for (const claim of claims) {
    const t0 = performance.now();
    let hits: Awaited<ReturnType<SearchProvider["search"]>>;
    try {
      hits = await search.search(claim.query, opts.perClaim * 2);
      logEvent("info", { event: "search_ok", id: opts.investigationId, ms: performance.now() - t0, count: hits.length });
    } catch (e) {
      failures += 1;
      logEvent("warn", { event: "search_failed", id: opts.investigationId, ms: performance.now() - t0, code: safeErrorCode(e) });
      hits = [];
    }
    const seen = new Set<string>();
    const claimTerms = terms(claim.text);
    const ranked = hits
      .map((h, i) => ({ h, i, a: authorityScore(h.url) }))
      .filter(({ h }) => {
        const key = canonicalUrl(h.url);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((x, y) => y.a - x.a || x.i - y.i)
      .slice(0, opts.perClaim);
    for (const { h, a } of ranked) {
      const excerpt = pickExcerpt(h.snippet || h.title, claimTerms, opts.excerptChars);
      if (!excerpt) continue;
      n += 1;
      out.push({
        ref: `e${n}`,
        claimId: claim.id,
        source: hostOf(h.url) || h.title,
        url: h.url,
        date: h.date,
        excerpt,
        stance: "context",
        authority: a,
      });
    }
  }
  return { items: out, searchFailed: claims.length > 0 && failures === claims.length };
}
