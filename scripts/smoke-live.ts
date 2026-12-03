/**
 * Live smoke test: one investigation end to end against the real LLM and search providers.
 * Run: bun run smoke:live            (uses a synthetic default claim)
 *      bun run smoke:live -- "text"  (your own synthetic claim text)
 * Bun loads .env automatically. Prints timings, label, source count and token count only.
 * Never prints claim text, model output, source content, or keys. Spends real tokens (two model calls max).
 */
import { getConfig } from "../lib/config.ts";
import { liveProviders } from "../lib/deps.ts";
import type { LlmProvider } from "../lib/providers/llm.ts";
import type { SearchProvider } from "../lib/providers/search.ts";
import { createInvestigation, runInvestigation, type Deps } from "../lib/pipeline/run.ts";
import { SpendCap } from "../lib/security/ratelimit.ts";
import { MemoryStore } from "../lib/store.ts";

const REQUIRED = ["LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL_EXTRACT", "LLM_MODEL_COMPARE", "SEARCH_API_KEY"] as const;
const missing = REQUIRED.filter((k) => !process.env[k]?.trim());
if (missing.length) {
  console.error(`smoke:live: missing settings in .env: ${missing.join(", ")}. See .env.example.`);
  process.exit(2);
}

const DEFAULT_CLAIM = "Voters in the United Kingdom must show photo identification to vote at polling stations in general elections.";
const text = (process.argv.slice(2).join(" ").trim() || DEFAULT_CLAIM).slice(0, 4000);

const ms = (t0: number) => `${Math.round(performance.now() - t0)} ms`;
const errCode = (e: unknown) => (e instanceof Error && /^[a-z_0-9]+$/.test(e.message) ? e.message : (e as Error)?.name ?? "error");

const cfg = getConfig();
const live = liveProviders(cfg);
const log: string[] = [];
let llmCalls = 0;
let searchCalls = 0;
let searchErrors = 0;

const llm: LlmProvider = {
  async complete(req) {
    const n = ++llmCalls;
    const t0 = performance.now();
    try {
      const res = await live.llm.complete(req);
      log.push(`llm call ${n} (${req.system.startsWith("TASK:EXTRACT") ? "extract" : "compare"}): ${ms(t0)}, ${res.tokens} tokens, ${res.text.length} chars out`);
      return res;
    } catch (e) {
      log.push(`llm call ${n}: FAILED ${errCode(e)} after ${ms(t0)}`);
      throw e;
    }
  },
};

const search: SearchProvider = {
  async search(q, limit) {
    const n = ++searchCalls;
    const t0 = performance.now();
    try {
      const hits = await live.search.search(q, limit);
      log.push(`search ${n}: ${ms(t0)}, ${hits.length} hits`);
      return hits;
    } catch (e) {
      searchErrors++;
      log.push(`search ${n}: FAILED ${errCode(e)} after ${ms(t0)}`);
      throw e;
    }
  },
};

const deps: Deps = {
  ...live,
  llm,
  search,
  store: new MemoryStore(),
  cfg,
  cap: new SpendCap(cfg.dailyTokenCap),
  demo: false,
};

console.log(`smoke:live: model extract=${cfg.modelExtract} compare=${cfg.modelCompare}, input ${text.length} chars`);
const t0 = performance.now();
const { id } = await createInvestigation({ kind: "text", text }, deps);
await runInvestigation(id, deps);
const inv = await deps.store.get(id);

for (const line of log) console.log(`  ${line}`);
const sources = inv?.report?.perClaim.reduce((n, c) => n + c.evidence.length, 0) ?? 0;
console.log(`total: ${ms(t0)}`);
console.log(`status: ${inv?.status ?? "missing"}`);
console.log(`claims: ${inv?.claims.length ?? 0}`);
console.log(`label: ${inv?.report?.label ?? "-"}`);
console.log(`sources shown: ${sources}`);
console.log(`tokens: ${inv?.tokens ?? 0} over ${llmCalls} model call(s), ${searchCalls} search call(s)`);

if (inv?.status !== "done") {
  console.error("smoke:live: FAILED, the investigation did not finish. See the failed step above.");
  process.exit(1);
}
if (searchErrors > 0 && searchErrors === searchCalls) {
  console.error("smoke:live: FAILED, every search call failed (check SEARCH_API_KEY).");
  process.exit(1);
}
if (llmCalls > 2) {
  console.warn(`smoke:live: WARNING, ${llmCalls} model calls; a retry happened because the model output did not match the schema.`);
}
console.log("smoke:live: OK");
