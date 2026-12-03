import { NextResponse } from "next/server";
import { getConfig } from "../../../lib/config.ts";
import { clientKey } from "../../../lib/security/ratelimit.ts";
import { sameOrigin } from "../../../lib/security/origin.ts";
import { parseCreateRequest, ValidationError } from "../../../lib/validate.ts";
import { parsePublicUrl, UnsafeUrlError } from "../../../lib/security/ssrf.ts";
import { BodyTooLargeError, readBodyWithLimit } from "../../../lib/security/body.ts";
import { getDeps, getLimiter, NotConfigured } from "../../../lib/deps.ts";
import { createInvestigation, runInvestigation } from "../../../lib/pipeline/run.ts";
import { NO_STORE } from "../../../lib/public.ts";

const MAX_BODY_BYTES = 20_000;

function fail(message: string, status: number, extra: Record<string, string> = {}) {
  return NextResponse.json({ error: message }, { status, headers: { ...NO_STORE, ...extra } });
}

export async function POST(request: Request) {
  if (!sameOrigin(request.headers)) return fail("That request came from somewhere we do not accept.", 403);
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return fail("That request is not in a format we accept.", 415);
  }

  const limit = getLimiter().take(clientKey(request.headers));
  if (!limit.ok) {
    return fail("You have checked a lot in a short time. Please wait a moment and try again.", 429, {
      "Retry-After": String(limit.retryAfterSeconds),
    });
  }

  let raw: Uint8Array;
  try {
    raw = await readBodyWithLimit(request, MAX_BODY_BYTES);
  } catch (e) {
    if (e instanceof BodyTooLargeError) return fail("That message is too long to check.", 413);
    return fail("We could not read that request.", 400);
  }

  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return fail("We could not read that request.", 400);
  }

  const cfg = getConfig();
  try {
    const input = parseCreateRequest(body, cfg.maxInputChars, { requireMediaReceipt: true });
    if (input.kind === "url") parsePublicUrl(input.url ?? ""); // reject private addresses early, before any work
    const deps = getDeps();
    const { id, cached, deleteToken } = await createInvestigation(input, deps);
    if (!cached) void runInvestigation(id, deps);
    return NextResponse.json({ id, deleteToken }, { status: 202, headers: NO_STORE });
  } catch (e) {
    if (e instanceof ValidationError || e instanceof UnsafeUrlError) return fail(e.message, 400);
    if (e instanceof NotConfigured) return fail(e.message, 503);
    return fail("Something went wrong. Please try again.", 500);
  }
}
