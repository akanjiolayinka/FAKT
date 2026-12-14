/**
 * "Try again" on a failed report sends the person to /check?retry=<id>. Only the report id
 * travels in the URL; the original text or link is read back from GET /api/investigations/<id>,
 * so nothing the person typed ends up in a query string, browser history or server logs.
 */

/** Server report ids only (22 base64url chars). Local media demo ids never prefill the form. */
const SERVER_ID = /^[A-Za-z0-9_-]{22}$/;

export function retryHref(id: string): string {
  return SERVER_ID.test(id) ? `/check?retry=${id}` : "/check";
}

/** Reads the retry id from a query string such as `?retry=abc`. Returns null for anything invalid. */
export function parseRetryId(search: string): string | null {
  try {
    const id = new URLSearchParams(search).get("retry");
    return id && SERVER_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

export type RetryInput = { mode: "text" | "url"; value: string; truncated: boolean; hadMedia: boolean };

/** Picks the original input out of a public report view. Returns null when there is nothing to restore. */
export function retryInput(view: unknown): RetryInput | null {
  if (!view || typeof view !== "object") return null;
  const input = (view as { input?: unknown }).input;
  if (!input || typeof input !== "object") return null;
  const { kind, text, url, truncated, media } = input as Record<string, unknown>;
  const value = kind === "text" ? text : kind === "url" ? url : undefined;
  if (typeof value !== "string" || !value.trim()) return null;
  return { mode: kind as "text" | "url", value, truncated: truncated === true, hadMedia: Boolean(media) };
}
