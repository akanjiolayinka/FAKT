import type { Claim } from "../types.ts";
import type { LlmProvider } from "../providers/llm.ts";
import { logEvent, safeErrorCode } from "../log.ts";
import { EXTRACT_SYSTEM, wrapData } from "./prompts.ts";

export type Usage = { tokens: number };
export type ExtractResult = { claims: Claim[]; parseFailed: boolean };

function parseJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("no_json");
  return JSON.parse(text.slice(start, end + 1));
}

/** Validates the model's extraction output. Throws on any shape problem. */
export function parseExtraction(raw: string, maxClaims: number): Claim[] {
  const obj = parseJson(raw) as { c?: unknown };
  if (!Array.isArray(obj.c)) throw new Error("bad_shape");
  const claims: Claim[] = [];
  for (const item of obj.c.slice(0, maxClaims)) {
    const it = item as { t?: unknown; q?: unknown };
    if (typeof it.t !== "string" || typeof it.q !== "string") throw new Error("bad_claim");
    const text = it.t.trim().slice(0, 300);
    const query = it.q.trim().slice(0, 160);
    if (text.length < 5 || query.length < 3) continue;
    claims.push({ id: `c${claims.length + 1}`, text, query });
  }
  return claims;
}

export async function extractClaims(
  llm: LlmProvider,
  model: string,
  text: string,
  maxClaims: number,
  usage: Usage,
  investigationId?: string,
  context: { country?: string; today?: string } = {},
): Promise<ExtractResult> {
  // Country and date go last so the stable instructions above stay cacheable.
  const place = context.country ? ` Context: elections in ${context.country.replace(/\b\w/g, (ch) => ch.toUpperCase())}.` : "";
  const when = context.today ? `${place ? "" : " Context:"} Today is ${context.today}. Add a year to a query only if the message gives one.` : "";
  const system = EXTRACT_SYSTEM.replace("{MAX}", String(maxClaims)).replace("{CONTEXT}", place || when ? `\n${(place + when).trim()}` : "");
  for (let attempt = 0; attempt < 2; attempt++) {
    const t0 = performance.now();
    const res = await llm.complete({ model, system, user: wrapData(text), maxTokens: 300 });
    usage.tokens += res.tokens;
    try {
      const claims = parseExtraction(res.text, maxClaims);
      logEvent("info", { event: "llm_extract", id: investigationId, ms: performance.now() - t0, tokens: res.tokens, count: claims.length });
      return { claims, parseFailed: false };
    } catch (e) {
      logEvent("warn", {
        event: "llm_extract_parse_failed",
        id: investigationId,
        ms: performance.now() - t0,
        tokens: res.tokens,
        code: safeErrorCode(e),
      });
    }
  }
  return { claims: [], parseFailed: true };
}
