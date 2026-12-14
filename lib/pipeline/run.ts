import { createHash } from "node:crypto";
import type { Config } from "../config.ts";
import type { Input, Investigation, Step } from "../types.ts";
import { ProviderError, type LlmProvider } from "../providers/llm.ts";
import type { SearchProvider } from "../providers/search.ts";
import type { Store } from "../store.ts";
import { hashDeleteToken, newId } from "../store.ts";
import type { SpendCap } from "../security/ratelimit.ts";
import { UnsafeUrlError } from "../security/ssrf.ts";
import { logEvent, safeErrorCode } from "../log.ts";
import { extractClaims } from "./extract.ts";
import { extractPageText } from "./html.ts";
import { canonicalUrl } from "./rank.ts";
import { retrieveEvidence } from "./retrieve.ts";
import { compareEvidence } from "./compare.ts";
import { inconclusiveReport } from "./verify.ts";
import { applyWeights } from "./weigh.ts";
import { enforceSourceCount } from "./honesty.ts";
import { findSignals } from "./signals.ts";
import { REFERENCE_FACTS } from "../facts/registry.ts";
import { needsAutoReview, requested } from "../review.ts";

export type Deps = {
  llm: LlmProvider;
  search: SearchProvider;
  fetchPage: (url: string) => Promise<string>;
  store: Store;
  cfg: Config;
  cap: SpendCap;
  demo: boolean;
};

/**
 * Bump when a change to the pipeline's logic should stop older cached reports being reused
 * (prompts, weighing rules, label checks). Model, country and fact changes are picked up automatically.
 */
export const PIPELINE_REVISION = "2026-12-14.4";

/** Identifies the pipeline that made a report, so a fix or a model change is not hidden behind the cache. */
export function pipelineTag(cfg: Config): string {
  const facts = createHash("sha256").update(JSON.stringify(REFERENCE_FACTS)).digest("hex").slice(0, 12);
  const parts = [PIPELINE_REVISION, cfg.mode, cfg.modelExtract, cfg.modelCompare, cfg.reasoningEffort ?? "", cfg.electionCountry ?? "", facts];
  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 16);
}

/**
 * inv.error is shown on the web and sent back over Telegram and WhatsApp, so it must be a fixed sentence.
 * A link-guard message is passed on only if it is plain words: no digits, colons or slashes, so no
 * address, URL, port or error code can ever reach a reader.
 */
/** Worst case for one model step: prompt (about 4 characters a token) plus output cap, times the one retry. */
export function callBudget(promptChars: number, maxOutput: number): number {
  return 2 * (Math.ceil(promptChars / 4) + maxOutput);
}

export function linkErrorMessage(e: unknown): string {
  const fallback = "We could not open that link.";
  if (!(e instanceof UnsafeUrlError)) return fallback;
  return e.message.length <= 120 && /^[A-Za-z][A-Za-z ,.']*$/.test(e.message) ? e.message : fallback;
}

export function fingerprint(input: Input): string {
  const basis =
    input.kind === "url"
      ? `url:${canonicalUrl(input.url ?? "")}`
      : `text:${(input.text ?? "").toLowerCase()}|media:${input.media?.sha256 ?? ""}`;
  return createHash("sha256").update(basis).digest("hex");
}

/** Creates the record and returns a creator-only deleteToken. Identical earlier submissions reuse cached reports. */
export async function createInvestigation(
  input: Input,
  deps: Deps,
): Promise<{ id: string; cached: boolean; deleteToken: string }> {
  const sha256 = fingerprint(input);
  const found = await deps.store.findByHash(sha256, { demo: deps.demo, pipeline: pipelineTag(deps.cfg) });
  // Reports made before evidence weighing existed are not reused, so every answer carries weights.
  const hit = found?.report?.strength ? found : undefined;
  const id = newId();
  const deleteToken = newId();
  const deleteTokenHash = hashDeleteToken(deleteToken);
  if (hit) {
    const copy = structuredClone(hit);
    // A pending request belongs to the earlier report; a finished review stays, because it is about the same content.
    if (copy.review?.status !== "reviewed") delete copy.review;
    await deps.store.put({
      ...copy,
      id,
      input,
      createdAt: new Date().toISOString(),
      tokens: 0,
      demo: deps.demo,
      deleteTokenHash,
    });
    logEvent("info", { event: "investigation_created", id, cached: true, demo: deps.demo });
    return { id, cached: true, deleteToken };
  }
  await deps.store.put({
    id,
    createdAt: new Date().toISOString(),
    status: "running",
    step: "reading",
    input,
    sha256,
    claims: [],
    tokens: 0,
    demo: deps.demo,
    deleteTokenHash,
  });
  logEvent("info", { event: "investigation_created", id, cached: false, demo: deps.demo });
  return { id, cached: false, deleteToken };
}

/**
 * Saves progress only while the record still exists, so a report the person deleted
 * mid-check is not written back by the background run.
 */
async function save(deps: Deps, inv: Investigation) {
  if (!(await deps.store.get(inv.id))) return;
  await deps.store.put(inv);
}

async function setStep(deps: Deps, inv: Investigation, step: Step) {
  inv.step = step;
  await save(deps, inv);
}

export async function runInvestigation(id: string, deps: Deps): Promise<void> {
  const inv = await deps.store.get(id);
  if (!inv || inv.status !== "running") return;
  const t0 = performance.now();
  const usage = { tokens: 0 };
  let charged = 0;
  const chargeNewTokens = () => {
    const delta = usage.tokens - charged;
    if (delta > 0) {
      deps.cap.add(delta);
      charged = usage.tokens;
    }
  };
  // Tokens held against the daily cap for the model call in flight (see SpendCap.reserve).
  let held = 0;
  const hold = (tokens: number) => {
    if (!deps.cap.reserve(tokens)) return false;
    held = tokens;
    return true;
  };
  const unhold = () => {
    if (held > 0) deps.cap.release(held);
    held = 0;
  };
  const BUSY = "FAKT is very busy right now. Please try again later.";
  const fail = async (message: string, code: string) => {
    unhold();
    chargeNewTokens();
    inv.status = "error";
    inv.error = message;
    inv.tokens = usage.tokens;
    logEvent("warn", { event: "investigation_failed", id, step: inv.step, ms: performance.now() - t0, tokens: usage.tokens, code });
    await save(deps, inv);
  };
  try {
    if (!deps.cap.allowed()) return fail(BUSY, "spend_cap");

    let text = inv.input.text ?? "";
    if (inv.input.kind === "url") {
      try {
        const extracted = extractPageText(await deps.fetchPage(inv.input.url ?? ""), deps.cfg.maxInputChars);
        text = extracted.text;
        if (extracted.truncated) inv.input.truncated = true;
      } catch (e) {
        return fail(linkErrorMessage(e), safeErrorCode(e));
      }
      if (text.length < 20) return fail("We could not find readable text on that page.", "empty_page");
    }

    if (!hold(callBudget(text.length + 1500, 300))) return fail(BUSY, "spend_cap");
    const extracted = await extractClaims(deps.llm, deps.cfg.modelExtract, text, deps.cfg.maxClaims, usage, id, {
      country: deps.cfg.electionCountry,
      today: new Date().toISOString().slice(0, 10),
    });
    unhold();
    chargeNewTokens();
    inv.claims = extracted.claims;
    if (extracted.claims.length === 0) {
      const reason = extracted.parseFailed
        ? "The analysis did not return a usable answer."
        : "We did not find a factual claim we could check in this.";
      inv.report = { ...inconclusiveReport(reason, []), strength: "none", signals: inv.input.kind === "text" ? findSignals(text) : [], demo: deps.demo, pipeline: pipelineTag(deps.cfg) };
      inv.status = "done";
      inv.step = "done";
      inv.tokens = usage.tokens;
      await save(deps, inv);
      logEvent("info", { event: "investigation_done", id, ms: performance.now() - t0, tokens: usage.tokens, count: 0, demo: deps.demo });
      return;
    }

    await setStep(deps, inv, "sources");
    const { items: retrieved, searchFailed } = await retrieveEvidence(deps.search, extracted.claims, {
      perClaim: deps.cfg.maxSourcesPerClaim,
      excerptChars: deps.cfg.excerptChars,
      investigationId: id,
      demo: deps.demo,
    });

    await setStep(deps, inv, "comparing");
    const evidenceChars = retrieved.reduce((n, r) => n + r.excerpt.length + r.source.length + 40, 0);
    if (retrieved.length > 0 && !hold(callBudget(evidenceChars + 2500, 700))) return fail(BUSY, "spend_cap");
    const report = await compareEvidence(deps.llm, deps.cfg.modelCompare, extracted.claims, retrieved, usage, {
      investigationId: id,
      searchFailed,
    });
    unhold();
    chargeNewTokens();
    // Code, not the model, decides how much each source counts and whether the label holds.
    // Model prose may not describe more sources than the reader is shown.
    const weighed = enforceSourceCount(applyWeights(report, new Map(retrieved.map((r) => [r.url, r.authority]))));
    const signals = inv.input.kind === "text" ? findSignals(text) : [];
    if (searchFailed && retrieved.length > 0) {
      weighed.explanation = `Our source search could not be reached right now, so only curated reference facts were checked. ${weighed.explanation}`;
    }
    inv.report = { ...weighed, signals, demo: deps.demo, pipeline: pipelineTag(deps.cfg) };
    inv.status = "done";
    inv.step = "done";
    // Only promise a person when review is set up.
    if (deps.cfg.reviewToken && needsAutoReview(inv)) inv.review = requested(new Date(), true);
    inv.tokens = usage.tokens;
    await save(deps, inv);
    logEvent("info", {
      event: "investigation_done",
      id,
      ms: performance.now() - t0,
      tokens: usage.tokens,
      count: retrieved.length,
      demo: deps.demo,
    });
  } catch (e) {
    // The AI provider's own rate limit is "busy", not a fault in the person's submission.
    if (e instanceof ProviderError && e.message === "llm_http_429") {
      return fail("FAKT is very busy right now. Please try again in a minute.", "provider_busy");
    }
    await fail("Something went wrong while checking this. Please try again.", safeErrorCode(e));
  }
}
