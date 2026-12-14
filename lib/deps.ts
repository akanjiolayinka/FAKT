import { getConfig, type Config } from "./config.ts";
import { OpenAiCompatibleLlm } from "./providers/llm.ts";
import { TavilySearch } from "./providers/search.ts";
import { GoogleVerifyAi, parseServiceAccount } from "./providers/verifyai.ts";
import { FakeLlm, FakeSearch, fakeFetchPage } from "./providers/fake.ts";
import { FakeTranscriber, OpenAiCompatibleTranscriber, type Transcriber } from "./providers/transcribe.ts";
import { FakeImageReader, OpenAiCompatibleImageReader, type ImageReader } from "./providers/vision.ts";
import { RateLimiter, SpendCap } from "./security/ratelimit.ts";
import { safeFetchText } from "./security/ssrf.ts";
import { getStore } from "./store.ts";
import type { Deps } from "./pipeline/run.ts";

export class NotConfigured extends Error {}

type CachedLlm = { key: string; client: OpenAiCompatibleLlm };
type CachedSearch = { key: string; client: TavilySearch };

const g = globalThis as unknown as {
  __faktLimiter?: RateLimiter;
  __faktMediaLimiter?: RateLimiter;
  __faktReadLimiter?: RateLimiter;
  __faktCap?: SpendCap;
  __faktLlm?: CachedLlm;
  __faktSearch?: CachedSearch;
  __faktDetector?: { key: string; client: GoogleVerifyAi };
  __faktTextLimiter?: RateLimiter;
  __faktSttCap?: SpendCap;
  __faktOcrCap?: SpendCap;
  __faktDetectorCap?: SpendCap;
};

export function getLimiter(): RateLimiter {
  g.__faktLimiter ??= new RateLimiter(6, 1 / 20); // 6 checks, then one every 20 seconds per visitor
  return g.__faktLimiter;
}

export function getMediaLimiter(): RateLimiter {
  g.__faktMediaLimiter ??= new RateLimiter(10, 1 / 10); // separate bucket so attaching screenshots doesn't halve check quota
  return g.__faktMediaLimiter;
}

export function getReadLimiter(): RateLimiter {
  g.__faktReadLimiter ??= new RateLimiter(120, 2); // allows polling every 1.5s while capping random-ID disk probes
  return g.__faktReadLimiter;
}

/** Live providers from config. Cached per credential pair so LLM variant fallback is remembered across requests. */
export function liveProviders(cfg: Config): Pick<Deps, "llm" | "search" | "fetchPage"> {
  if (!cfg.llmBaseUrl || !cfg.llmApiKey || !cfg.modelExtract || !cfg.modelCompare || !cfg.searchApiKey) {
    throw new NotConfigured("FAKT is not set up to check claims yet.");
  }
  const baseUrl = cfg.llmBaseUrl.trim();
  const llmKey = cfg.llmApiKey.trim();
  const llmCacheKey = `${baseUrl}\0${llmKey}\0${cfg.reasoningEffort ?? ""}`;
  if (!g.__faktLlm || g.__faktLlm.key !== llmCacheKey) {
    g.__faktLlm = { key: llmCacheKey, client: new OpenAiCompatibleLlm(baseUrl, llmKey, 30_000, { reasoningEffort: cfg.reasoningEffort }) };
  }
  const searchKey = cfg.searchApiKey.trim();
  const searchCacheKey = `${searchKey}\0${cfg.electionCountry ?? ""}`;
  if (!g.__faktSearch || g.__faktSearch.key !== searchCacheKey) {
    g.__faktSearch = { key: searchCacheKey, client: new TavilySearch(searchKey, 15_000, { country: cfg.electionCountry }) };
  }
  return {
    llm: g.__faktLlm.client,
    search: g.__faktSearch.client,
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

/**
 * The optional external AI-image detector. Null when it is not configured or in demo mode, so a
 * file never leaves the server unless someone has set it up and the visitor asks for it.
 */
export function getDetector(cfg: Config = getConfig()): GoogleVerifyAi | null {
  if (cfg.mode !== "live" || !cfg.googleProjectId || !cfg.googleServiceAccountJson) return null;
  const key = `${cfg.googleProjectId}\0${cfg.googleServiceAccountJson.length}`;
  if (g.__faktDetector?.key === key) return g.__faktDetector.client;
  const account = parseServiceAccount(cfg.googleServiceAccountJson);
  if (!account) return null;
  g.__faktDetector = { key, client: new GoogleVerifyAi(cfg.googleProjectId, account) };
  return g.__faktDetector.client;
}
/**
 * Daily cap on calls to the external AI-image detector (counts calls, not tokens). Set with
 * DAILY_DETECTOR_CALLS; default 200. Callers check allowed() and add(1) before the await, so two
 * requests cannot both take the last call.
 */
export function getDetectorCap(): SpendCap {
  const n = Number.parseInt(process.env.DAILY_DETECTOR_CALLS ?? "", 10);
  g.__faktDetectorCap ??= new SpendCap(Number.isFinite(n) && n >= 0 ? n : 200);
  return g.__faktDetectorCap;
}

/** Reading a file's words is costlier than a check, so it has its own, tighter bucket: 4, then one a minute. */
export function getTextLimiter(): RateLimiter {
  g.__faktTextLimiter ??= new RateLimiter(4, 1 / 60);
  return g.__faktTextLimiter;
}

/** Daily caps: seconds of audio sent for transcription, and images sent to be read. */
export function getTextCaps(cfg: Config = getConfig()): { stt: SpendCap; ocr: SpendCap } {
  g.__faktSttCap ??= new SpendCap(cfg.dailyTranscribeSeconds);
  g.__faktOcrCap ??= new SpendCap(cfg.dailyImageTextCalls);
  return { stt: g.__faktSttCap, ocr: g.__faktOcrCap };
}

/** Speech-to-text, or null when not set up. Demo mode uses a fixed transcript and calls nothing. */
export function getTranscriber(cfg: Config = getConfig()): Transcriber | null {
  if (cfg.mode === "fake") return new FakeTranscriber();
  if (!cfg.transcribeModel || !cfg.transcribeBaseUrl || !cfg.transcribeApiKey) return null;
  return new OpenAiCompatibleTranscriber(cfg.transcribeBaseUrl, cfg.transcribeApiKey, cfg.transcribeModel);
}

/** Screenshot reader, or null when not set up. Demo mode uses fixed text and calls nothing. */
export function getImageReader(cfg: Config = getConfig()): ImageReader | null {
  if (cfg.mode === "fake") return new FakeImageReader();
  if (!cfg.visionModel || !cfg.visionBaseUrl || !cfg.visionApiKey) return null;
  return new OpenAiCompatibleImageReader(cfg.visionBaseUrl, cfg.visionApiKey, cfg.visionModel);
}
