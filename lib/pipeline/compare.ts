import type { Claim, Report } from "../types.ts";
import type { LlmProvider } from "../providers/llm.ts";
import { logEvent, safeErrorCode } from "../log.ts";
import { COMPARE_SYSTEM, neutralizeLine, wrapData } from "./prompts.ts";
import type { Retrieved } from "./retrieve.ts";
import { BadModelOutput, buildReport, inconclusiveReport } from "./verify.ts";
import type { Usage } from "./extract.ts";

function evidenceBlock(claims: Claim[], retrieved: Retrieved[]): string {
  return claims
    .map((c) => {
      const rows = retrieved
        .filter((r) => r.claimId === c.id)
        // Official facts first: the model weighs what it reads first more reliably.
        .sort((a, b) => Number(Boolean(b.reference)) - Number(Boolean(a.reference)))
        .map((r) =>
          r.reference
            ? `[${r.ref}] ${r.source}, official reference (checked ${r.date}): ${r.excerpt}`
            : `[${r.ref}] ${neutralizeLine(r.source)}${r.date ? ` (${r.date})` : ""}: ${neutralizeLine(r.excerpt)}`,
        )
        .join("\n");
      // Claim text came from the model reading untrusted input, so it gets the same treatment.
      return `{${c.id}} ${neutralizeLine(c.text)}\n${rows || "(no sources found)"}`;
    })
    .join("\n\n");
}

export async function compareEvidence(
  llm: LlmProvider,
  model: string,
  claims: Claim[],
  retrieved: Retrieved[],
  usage: Usage,
  opts: { investigationId?: string; searchFailed?: boolean } = {},
): Promise<Report> {
  if (retrieved.length === 0) {
    const reason = opts.searchFailed
      ? "Our source search could not be reached right now, so no sources were checked."
      : "We could not find sources that speak to this claim.";
    return inconclusiveReport(reason, claims);
  }
  const user = wrapData(evidenceBlock(claims, retrieved));
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const t0 = performance.now();
    const res = await llm.complete({ model, system: COMPARE_SYSTEM, user, maxTokens: 700 });
    usage.tokens += res.tokens;
    try {
      const report = buildReport(res.text, claims, retrieved);
      logEvent("info", { event: "llm_compare", id: opts.investigationId, ms: performance.now() - t0, tokens: res.tokens });
      return report;
    } catch (e) {
      lastError = e instanceof BadModelOutput ? e.message : safeErrorCode(e);
      logEvent("warn", {
        event: "llm_compare_parse_failed",
        id: opts.investigationId,
        ms: performance.now() - t0,
        tokens: res.tokens,
        code: lastError,
      });
    }
  }
  logEvent("warn", { event: "llm_compare_inconclusive", id: opts.investigationId, code: lastError || "parse_failed" });
  return inconclusiveReport("The analysis did not return a usable answer.", claims);
}
