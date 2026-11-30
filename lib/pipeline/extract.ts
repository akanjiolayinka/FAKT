import type { Claim } from "../types.ts";
import type { LlmProvider } from "../providers/llm.ts";
import { EXTRACT_SYSTEM, wrapData } from "./prompts.ts";

export type Usage = { tokens: number };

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
): Promise<Claim[]> {
  const system = EXTRACT_SYSTEM.replace("{MAX}", String(maxClaims));
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await llm.complete({ model, system, user: wrapData(text), maxTokens: 300 });
    usage.tokens += res.tokens;
    try {
      return parseExtraction(res.text, maxClaims);
    } catch {
      /* retry once */
    }
  }
  return [];
}
