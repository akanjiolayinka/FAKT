import type { Claim, Evidence } from "../types.ts";
import type { SearchProvider } from "../providers/search.ts";
import { authorityScore, hostOf, pickExcerpt, terms } from "./rank.ts";

export type Retrieved = Evidence & { ref: string; authority: number };

/** Searches for each claim, ranks by authority then search order, and keeps a short excerpt per source. */
export async function retrieveEvidence(
  search: SearchProvider,
  claims: Claim[],
  opts: { perClaim: number; excerptChars: number; searchesPerClaim?: number },
): Promise<Retrieved[]> {
  const out: Retrieved[] = [];
  let n = 0;
  for (const claim of claims) {
    const hits = await search.search(claim.query, opts.perClaim * 2).catch(() => []);
    const seen = new Set<string>();
    const claimTerms = terms(claim.text);
    const ranked = hits
      .map((h, i) => ({ h, i, a: authorityScore(h.url) }))
      .filter(({ h }) => {
        const key = h.url.replace(/#.*$/, "");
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
  return out;
}
