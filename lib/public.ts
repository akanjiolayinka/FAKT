import type { Investigation } from "./types.ts";

/** What the browser is allowed to see of a stored investigation. Never exposes deleteTokenHash. */
export function toPublic(inv: Investigation, includeTokens = false) {
  return {
    id: inv.id,
    createdAt: inv.createdAt,
    status: inv.status,
    step: inv.step,
    error: inv.error,
    input: { kind: inv.input.kind, text: inv.input.text, url: inv.input.url, truncated: inv.input.truncated ?? false, media: inv.input.media, textFrom: inv.input.textFrom, textEdited: inv.input.textEdited },
    sha256: inv.sha256,
    claims: inv.claims,
    report: inv.report,
    review: inv.review,
    ...(includeTokens ? { tokens: inv.tokens } : {}),
  };
}

export const NO_STORE = { "Cache-Control": "no-store" };
