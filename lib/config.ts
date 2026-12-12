const EFFORTS = ["low", "medium", "high"] as const;
function effort(): (typeof EFFORTS)[number] | undefined {
  const raw = process.env.LLM_REASONING_EFFORT?.trim().toLowerCase();
  return EFFORTS.find((e) => e === raw);
}

/** Lowercase country name for search preference and prompt context, e.g. "nigeria". Letters and spaces only. */
function country(): string | undefined {
  const raw = process.env.ELECTION_COUNTRY?.trim().toLowerCase() ?? "";
  return /^[a-z][a-z ]{1,39}$/.test(raw) ? raw : undefined;
}

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw === undefined || raw === "" ? NaN : Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export function getConfig() {
  return {
    // Unified with next.config.ts (FAKT_DEV is "1" only during `next dev`, never in production).
    dev: process.env.FAKT_DEV === "1",
    mode: process.env.PROVIDER_MODE === "live" ? ("live" as const) : ("fake" as const),
    llmBaseUrl: process.env.LLM_BASE_URL ?? "",
    llmApiKey: process.env.LLM_API_KEY ?? "",
    modelExtract: process.env.LLM_MODEL_EXTRACT ?? "",
    modelCompare: process.env.LLM_MODEL_COMPARE ?? "",
    /** Optional; only for reasoning models that accept `reasoning_effort` (e.g. gpt-oss on Groq). */
    reasoningEffort: effort(),
    electionCountry: country(),
    searchApiKey: process.env.SEARCH_API_KEY ?? "",
    /** Optional Google Verify AI detector (images only, by Google allowlist). Server-side only. */
    googleProjectId: process.env.GOOGLE_CLOUD_PROJECT_ID?.trim() ?? "",
    googleServiceAccountJson: process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? "",
    maxClaims: int("MAX_CLAIMS", 3),
    maxSourcesPerClaim: int("MAX_SOURCES_PER_CLAIM", 4),
    maxInputChars: int("MAX_INPUT_CHARS", 4000),
    dailyTokenCap: int("DAILY_SPEND_CAP_TOKENS", 200000),
    maxUploadBytes: int("MAX_UPLOAD_MB", 10) * 1024 * 1024,
    maxRecordingBytes: int("MAX_RECORDING_MB", 25) * 1024 * 1024,
    maxRecordingSeconds: int("MAX_RECORDING_SECONDS", 180),
    retentionDays: int("REPORT_RETENTION_DAYS", 7),
    /** How many proxies in front of the app append to x-forwarded-for. */
    trustProxyHops: int("TRUST_PROXY_HOPS", 1),
    excerptChars: 300,
  };
}

export type Config = ReturnType<typeof getConfig>;
