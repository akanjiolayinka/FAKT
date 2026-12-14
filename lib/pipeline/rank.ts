const STOP = new Set("a an and are as at be by for from has have in is it its of on or that the this to was were will with not no".split(" "));

const TRACKING_PARAMS = new Set(["fbclid", "gclid", "mc_cid", "mc_eid", "ref", "ref_src", "ref_url", "igshid"]);

const SOCIAL_AND_BLOG_DOMAINS = [
  "facebook.com",
  "fb.com",
  "twitter.com",
  "x.com",
  "tiktok.com",
  "instagram.com",
  "reddit.com",
  "youtube.com",
  "youtu.be",
  "t.me",
  "telegram.me",
  "whatsapp.com",
  "blogspot.com",
  "wordpress.com",
  "medium.com",
  "substack.com",
  "tumblr.com",
  "wixsite.com",
  "weebly.com",
  "sites.google.com",
  "social.demo.example",
  "blog.demo.example",
];

const ELECTORAL_AND_FACTCHECK_DOMAINS = [
  "inecnigeria.org",
  "electoralcommission.org.uk",
  "elections.ca",
  "elections.org.za",
  "iebc.or.ke",
  "africacheck.org",
  "dubawa.org",
  "factcheck.org",
  "fullfact.org",
  "politifact.com",
  "snopes.com",
  "checkyourfact.com",
  "leadstories.com",
  "pesacheck.org",
  // Nigerian fact-checkers (IFCN signatories or established newsroom desks).
  "factcheckhub.com",
  "icirnigeria.org",
  "elections.demo.example",
  "factcheck.demo.example",
];

const WIRE_AND_MAJOR_NEWS_DOMAINS = [
  "reuters.com",
  "apnews.com",
  "bbc.com",
  "bbc.co.uk",
  "aljazeera.com",
  "dw.com",
  "afp.com",
  "npr.org",
  "pbs.org",
  "theguardian.com",
  "premiumtimesng.com",
  "channelstv.com",
  "punchng.com",
  // Established Nigerian newsrooms.
  "thecable.ng",
  "guardian.ng",
  "vanguardngr.com",
  "dailytrust.com",
  "thisdaylive.com",
  "businessday.ng",
  "leadership.ng",
  "tribuneonlineng.com",
  "sunnewsonline.com",
  "arise.tv",
  "nannews.ng",
];

const DEMO_NEWS_DOMAINS = ["news.demo.example"];

function matchesDomain(host: string, domains: readonly string[]): boolean {
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
}

export function terms(s: string): string[] {
  return s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !STOP.has(w));
}

/** Canonicalizes a URL for caching and evidence deduplication (lowercases host, strips fragment & tracking params). */
export function canonicalUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.hash = "";
    u.hostname = u.hostname.toLowerCase().replace(/\.+$/, "");
    for (const key of [...u.searchParams.keys()]) {
      const k = key.toLowerCase();
      if (k.startsWith("utm_") || TRACKING_PARAMS.has(k)) u.searchParams.delete(key);
    }
    u.searchParams.sort();
    if (u.pathname.length > 1 && u.pathname.endsWith("/")) {
      u.pathname = u.pathname.replace(/\/+$/, "");
    }
    return u.toString();
  } catch {
    return rawUrl.replace(/#.*$/, "");
  }
}

/**
 * Authority score from exact domain/TLD registries (higher is more authoritative).
 * Social/blog denylist is checked first so spoofed subdomains (e.g. inec.blogspot.com) never rank high.
 */
export function authorityScore(rawUrl: string): number {
  let host = "";
  try {
    host = new URL(rawUrl).hostname.toLowerCase().replace(/\.+$/, "");
  } catch {
    return 0;
  }
  if (matchesDomain(host, SOCIAL_AND_BLOG_DOMAINS)) return 0;
  if (/(^|\.)(gov|gob|go|govt)(\.[a-z]{2})?$/.test(host) || /\.gov\.[a-z]{2}$/.test(host)) return 5;
  if (matchesDomain(host, ELECTORAL_AND_FACTCHECK_DOMAINS)) return 4;
  if (matchesDomain(host, WIRE_AND_MAJOR_NEWS_DOMAINS) || /\.(edu|ac\.[a-z]{2})$/.test(host)) return 3;
  if (matchesDomain(host, DEMO_NEWS_DOMAINS)) return 2;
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
