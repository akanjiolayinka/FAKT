import { createHash } from "node:crypto";
import type { Config } from "../config.ts";
import type { Input, Investigation, Step } from "../types.ts";
import type { LlmProvider } from "../providers/llm.ts";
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

export type Deps = {
  llm: LlmProvider;
  search: SearchProvider;
  fetchPage: (url: string) => Promise<string>;
  store: Store;
  cfg: Config;
  cap: SpendCap;
  demo: boolean;
};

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
  const hit = await deps.store.findByHash(sha256, { demo: deps.demo });
  const id = newId();
  const deleteToken = newId();
  const deleteTokenHash = hashDeleteToken(deleteToken);
  if (hit) {
    await deps.store.put({
      ...structuredClone(hit),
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

async function setStep(deps: Deps, inv: Investigation, step: Step) {
  inv.step = step;
  await deps.store.put(inv);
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
  const fail = async (message: string, code: string) => {
    chargeNewTokens();
    inv.status = "error";
    inv.error = message;
    inv.tokens = usage.tokens;
    logEvent("warn", { event: "investigation_failed", id, step: inv.step, ms: performance.now() - t0, tokens: usage.tokens, code });
    await deps.store.put(inv);
  };
  try {
    if (!deps.cap.allowed()) return fail("FAKT is very busy right now. Please try again later.", "spend_cap");

    let text = inv.input.text ?? "";
    if (inv.input.kind === "url") {
      try {
        const extracted = extractPageText(await deps.fetchPage(inv.input.url ?? ""), deps.cfg.maxInputChars);
        text = extracted.text;
        if (extracted.truncated) inv.input.truncated = true;
      } catch (e) {
        return fail(e instanceof UnsafeUrlError ? e.message : "We could not open that link.", safeErrorCode(e));
      }
      if (text.length < 20) return fail("We could not find readable text on that page.", "empty_page");
    }

    const extracted = await extractClaims(deps.llm, deps.cfg.modelExtract, text, deps.cfg.maxClaims, usage, id);
    chargeNewTokens();
    inv.claims = extracted.claims;
    if (extracted.claims.length === 0) {
      const reason = extracted.parseFailed
        ? "The analysis did not return a usable answer."
        : "We did not find a factual claim we could check in this.";
      inv.report = { ...inconclusiveReport(reason, []), demo: deps.demo };
      inv.status = "done";
      inv.step = "done";
      inv.tokens = usage.tokens;
      await deps.store.put(inv);
      logEvent("info", { event: "investigation_done", id, ms: performance.now() - t0, tokens: usage.tokens, count: 0, demo: deps.demo });
      return;
    }

    await setStep(deps, inv, "sources");
    const { items: retrieved, searchFailed } = await retrieveEvidence(deps.search, extracted.claims, {
      perClaim: deps.cfg.maxSourcesPerClaim,
      excerptChars: deps.cfg.excerptChars,
      investigationId: id,
    });

    await setStep(deps, inv, "comparing");
    if (!deps.cap.allowed()) return fail("FAKT is very busy right now. Please try again later.", "spend_cap");
    const report = await compareEvidence(deps.llm, deps.cfg.modelCompare, extracted.claims, retrieved, usage, {
      investigationId: id,
      searchFailed,
    });
    chargeNewTokens();
    inv.report = { ...report, demo: deps.demo };
    inv.status = "done";
    inv.step = "done";
    inv.tokens = usage.tokens;
    await deps.store.put(inv);
    logEvent("info", {
      event: "investigation_done",
      id,
      ms: performance.now() - t0,
      tokens: usage.tokens,
      count: retrieved.length,
      demo: deps.demo,
    });
  } catch (e) {
    await fail("Something went wrong while checking this. Please try again.", safeErrorCode(e));
  }
}
