import { createHash } from "node:crypto";
import type { Config } from "../config.ts";
import type { Input, Investigation, Step } from "../types.ts";
import type { LlmProvider } from "../providers/llm.ts";
import type { SearchProvider } from "../providers/search.ts";
import type { Store } from "../store.ts";
import { newId } from "../store.ts";
import type { SpendCap } from "../security/ratelimit.ts";
import { UnsafeUrlError } from "../security/ssrf.ts";
import { extractClaims } from "./extract.ts";
import { htmlToText } from "./html.ts";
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
    input.kind === "url" ? `url:${input.url}` : `text:${(input.text ?? "").toLowerCase()}|media:${input.media?.sha256 ?? ""}`;
  return createHash("sha256").update(basis).digest("hex");
}

/** Creates the record. Identical earlier submissions are copied from cache so no tokens are spent. */
export async function createInvestigation(input: Input, deps: Deps): Promise<{ id: string; cached: boolean }> {
  const sha256 = fingerprint(input);
  const hit = await deps.store.findByHash(sha256);
  const id = newId();
  if (hit) {
    await deps.store.put({ ...structuredClone(hit), id, input, createdAt: new Date().toISOString(), tokens: 0 });
    return { id, cached: true };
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
  });
  return { id, cached: false };
}

async function setStep(deps: Deps, inv: Investigation, step: Step) {
  inv.step = step;
  await deps.store.put(inv);
}

export async function runInvestigation(id: string, deps: Deps): Promise<void> {
  const inv = await deps.store.get(id);
  if (!inv || inv.status !== "running") return;
  const usage = { tokens: 0 };
  const fail = async (message: string) => {
    inv.status = "error";
    inv.error = message;
    inv.tokens = usage.tokens;
    await deps.store.put(inv);
  };
  try {
    if (!deps.cap.allowed()) return fail("FAKT is very busy right now. Please try again later.");

    let text = inv.input.text ?? "";
    if (inv.input.kind === "url") {
      try {
        text = htmlToText(await deps.fetchPage(inv.input.url ?? ""), deps.cfg.maxInputChars);
      } catch (e) {
        return fail(e instanceof UnsafeUrlError ? e.message : "We could not open that link.");
      }
      if (text.length < 20) return fail("We could not find readable text on that page.");
    }

    const claims = await extractClaims(deps.llm, deps.cfg.modelExtract, text, deps.cfg.maxClaims, usage);
    inv.claims = claims;
    if (claims.length === 0) {
      inv.report = { ...inconclusiveReport("We did not find a factual claim we could check in this.", []), demo: deps.demo };
      inv.status = "done";
      inv.step = "done";
      inv.tokens = usage.tokens;
      deps.cap.add(usage.tokens);
      await deps.store.put(inv);
      return;
    }

    await setStep(deps, inv, "sources");
    const retrieved = await retrieveEvidence(deps.search, claims, {
      perClaim: deps.cfg.maxSourcesPerClaim,
      excerptChars: deps.cfg.excerptChars,
    });

    await setStep(deps, inv, "comparing");
    if (!deps.cap.allowed()) return fail("FAKT is very busy right now. Please try again later.");
    const report = await compareEvidence(deps.llm, deps.cfg.modelCompare, claims, retrieved, usage);
    inv.report = { ...report, demo: deps.demo };
    inv.status = "done";
    inv.step = "done";
    inv.tokens = usage.tokens;
    deps.cap.add(usage.tokens);
    await deps.store.put(inv);
  } catch {
    deps.cap.add(usage.tokens);
    await fail("Something went wrong while checking this. Please try again.");
  }
}
