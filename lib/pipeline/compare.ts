import type { Claim, Report } from "../types.ts";
import type { LlmProvider } from "../providers/llm.ts";
import { COMPARE_SYSTEM, wrapData } from "./prompts.ts";
import type { Retrieved } from "./retrieve.ts";
import { BadModelOutput, buildReport, inconclusiveReport } from "./verify.ts";
import type { Usage } from "./extract.ts";

function evidenceBlock(claims: Claim[], retrieved: Retrieved[]): string {
  return claims
    .map((c) => {
      const rows = retrieved
        .filter((r) => r.claimId === c.id)
        .map((r) => `[${r.ref}] ${r.source}${r.date ? ` (${r.date})` : ""}: ${r.excerpt}`)
        .join("\n");
      return `{${c.id}} ${c.text}\n${rows || "(no sources found)"}`;
    })
    .join("\n\n");
}

export async function compareEvidence(
  llm: LlmProvider,
  model: string,
  claims: Claim[],
  retrieved: Retrieved[],
  usage: Usage,
): Promise<Report> {
  if (retrieved.length === 0) {
    return inconclusiveReport("We could not find sources that speak to this claim.", claims);
  }
  const user = wrapData(evidenceBlock(claims, retrieved));
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await llm.complete({ model, system: COMPARE_SYSTEM, user, maxTokens: 700 });
    usage.tokens += res.tokens;
    try {
      return buildReport(res.text, claims, retrieved);
    } catch (e) {
      lastError = e instanceof BadModelOutput ? e.message : "error";
    }
  }
  return inconclusiveReport("The analysis did not return a usable answer.", claims);
}
