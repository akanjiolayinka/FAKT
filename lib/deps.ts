import { getConfig, type Config } from "./config.ts";
import { OpenAiCompatibleLlm } from "./providers/llm.ts";
import { TavilySearch } from "./providers/search.ts";
import { FakeLlm, FakeSearch, fakeFetchPage } from "./providers/fake.ts";
import { RateLimiter, SpendCap } from "./security/ratelimit.ts";
import { safeFetchText } from "./security/ssrf.ts";
import { getStore } from "./store.ts";
import type { Deps } from "./pipeline/run.ts";

export class NotConfigured extends Error {}

const g = globalThis as unknown as { __faktLimiter?: RateLimiter; __faktCap?: SpendCap };

export function getLimiter(): RateLimiter {
  g.__faktLimiter ??= new RateLimiter(6, 1 / 20); // 6 checks, then one every 20 seconds per visitor
  return g.__faktLimiter;
}

/** Live providers from config. Throws NotConfigured if any required setting is missing. */
export function liveProviders(cfg: Config): Pick<Deps, "llm" | "search" | "fetchPage"> {
  if (!cfg.llmBaseUrl || !cfg.llmApiKey || !cfg.modelExtract || !cfg.modelCompare || !cfg.searchApiKey) {
    throw new NotConfigured("FAKT is not set up to check claims yet.");
  }
  return {
    llm: new OpenAiCompatibleLlm(cfg.llmBaseUrl.trim(), cfg.llmApiKey.trim()),
    search: new TavilySearch(cfg.searchApiKey.trim()),
    fetchPage: async (url) => (await safeFetchText(url, { maxBytes: 1_000_000 })).body,
  };
}

export function getDeps(): Deps {
  const cfg = getConfig();
  g.__faktCap ??= new SpendCap(cfg.dailyTokenCap);
  const store = getStore(cfg.retentionDays);
  if (cfg.mode === "fake") {
    return { llm: new FakeLlm(), search: new FakeSearch(), fetchPage: fakeFetchPage, store, cfg, cap: g.__faktCap, demo: true };
  }
  return {
    ...liveProviders(cfg),
    store,
    cfg,
    cap: g.__faktCap,
    demo: false,
  };
}
