export type SearchHit = { title: string; url: string; snippet: string; date?: string };

export interface SearchProvider {
  search(query: string, limit: number): Promise<SearchHit[]>;
}

/** Tavily search API, called with plain fetch. */
export class TavilySearch implements SearchProvider {
  constructor(private apiKey: string) {}

  async search(query: string, limit: number): Promise<SearchHit[]> {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({ query, max_results: limit, search_depth: "basic", include_answer: false }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`search_http_${res.status}`);
    const data = (await res.json()) as { results?: { title?: string; url?: string; content?: string; published_date?: string }[] };
    return (data.results ?? [])
      .filter((r) => typeof r.url === "string" && /^https?:\/\//i.test(r.url))
      .map((r) => ({
        title: String(r.title ?? "").slice(0, 200),
        url: r.url as string,
        snippet: String(r.content ?? "").slice(0, 1200),
        date: r.published_date ? String(r.published_date).slice(0, 10) : undefined,
      }));
  }
}
