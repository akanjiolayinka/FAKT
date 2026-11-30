const STOP = new Set("a an and are as at be by for from has have in is it its of on or that the this to was were will with not no".split(" "));

export function terms(s: string): string[] {
  return s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !STOP.has(w));
}

/** Heuristic authority score from the host name. Higher is more authoritative. Search rank alone never decides. */
export function authorityScore(rawUrl: string): number {
  let host = "";
  try {
    host = new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return 0;
  }
  if (/(^|\.)(gov|gob|go|govt)(\.[a-z]{2})?$/.test(host) || /\.gov\.[a-z]{2}$/.test(host)) return 5;
  if (/(electoral|election|elections|inec|commission)/.test(host)) return 4;
  if (/(factcheck|fact-check|africacheck|snopes|fullfact|politifact)/.test(host)) return 4;
  if (/(reuters|apnews|bbc|aljazeera|dw\.com|afp)/.test(host)) return 3;
  if (/\.(edu|ac\.[a-z]{2})$/.test(host)) return 3;
  if (/(news|times|post|daily|herald|tribune)/.test(host)) return 2;
  if (/(facebook|twitter|x\.com|tiktok|instagram|reddit|blogspot|wordpress|medium)/.test(host)) return 0;
  return 1;
}

/** Choose the sentence(s) of a snippet that overlap most with the claim, capped in length. */
export function pickExcerpt(text: string, claimTerms: string[], maxChars: number): string {
  const sentences = text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length === 0) return "";
  const want = new Set(claimTerms);
  const scored = sentences
    .map((s, i) => ({ s, i, score: terms(s).filter((t) => want.has(t)).length }))
    .sort((a, b) => b.score - a.score || a.i - b.i);
  let out = scored[0].s;
  if (out.length > maxChars) return out.slice(0, maxChars - 1).trimEnd() + "\u2026";
  const second = scored[1];
  if (second && second.score > 0 && out.length + second.s.length + 1 <= maxChars) {
    out = scored[0].i < second.i ? `${out} ${second.s}` : `${second.s} ${out}`;
  }
  return out;
}

export function hostOf(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
