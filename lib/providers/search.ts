import { ProviderError } from "./llm.ts";

export type SearchHit = { title: string; url: string; snippet: string; date?: string };

export interface SearchProvider {
  search(query: string, limit: number): Promise<SearchHit[]>;
}

/** Normalizes a provider date (ISO or RFC 2822) to YYYY-MM-DD, or undefined if unusable. */
export function normalizeDate(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : undefined;
}

function httpUrl(u: unknown): string | undefined {
  if (typeof u !== "string") return undefined;
  try {
    const p = new URL(u);
    if (p.protocol !== "http:" && p.protocol !== "https:") return undefined;
    if (p.username || p.password) return undefined;
    return p.href;
  } catch {
    return undefined;
  }
}

/** Tavily search API, called with plain fetch. Key goes in the Authorization header (current API). */
export class TavilySearch implements SearchProvider {
  constructor(
    private apiKey: string,
    private timeoutMs = 15_000,
    private opts: { country?: string } = {},
  ) {}

  async search(query: string, limit: number): Promise<SearchHit[]> {
    let res: Response;
    try {
      res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          query: query.slice(0, 400),
          max_results: Math.max(1, Math.min(20, Math.floor(limit))),
          search_depth: "basic",
          include_answer: false,
          include_published_date: true,
          ...(this.opts.country ? { country: this.opts.country } : {}),
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
        // Never follow a redirect with the API key attached.
        redirect: "error",
      });
    } catch (e) {
      const name = (e as { name?: string })?.name;
      throw new ProviderError(name === "TimeoutError" || name === "AbortError" ? "search_timeout" : "search_network");
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new ProviderError(`search_http_${res.status}`);
    }
    let data: { results?: unknown };
    try {
      data = (await res.json()) as { results?: unknown };
    } catch {
      throw new ProviderError("search_bad_json");
    }
    const results = data && Array.isArray(data.results) ? data.results : [];
    const hits: SearchHit[] = [];
    for (const r of results as { title?: unknown; url?: unknown; content?: unknown; published_date?: unknown }[]) {
      const url = r && httpUrl(r.url);
      if (!url) continue;
      hits.push({
        title: typeof r.title === "string" ? r.title.slice(0, 200) : "",
        url,
        snippet: typeof r.content === "string" ? r.content.slice(0, 1200) : "",
        date: normalizeDate(r.published_date),
      });
    }
    return hits;
  }
}
