import { NextResponse } from "next/server";
import { getConfig } from "../../../../lib/config.ts";
import { getStore, ID_PATTERN } from "../../../../lib/store.ts";
import { clientKey } from "../../../../lib/security/ratelimit.ts";
import { getReadLimiter } from "../../../../lib/deps.ts";
import { BodyTooLargeError, readBodyWithLimit } from "../../../../lib/security/body.ts";
import { ValidationError } from "../../../../lib/validate.ts";
import { NO_STORE, toPublic } from "../../../../lib/public.ts";
import { applyReview, parseDecision, reviewerAuthorized } from "../../../../lib/review.ts";
import { logEvent } from "../../../../lib/log.ts";

type Ctx = { params: Promise<{ id: string }> };
const fail = (error: string, status: number, extra: Record<string, string> = {}) =>
  NextResponse.json({ error }, { status, headers: { ...NO_STORE, ...extra } });

/**
 * Reviewer only: keep or change the label, with a note. The key is sent in a header that browsers never
 * add on their own, so another site cannot make a reviewer's browser send a decision.
 */
export async function POST(req: Request, { params }: Ctx) {
  const limit = getReadLimiter().take(clientKey(req.headers));
  if (!limit.ok) return fail("Please wait a moment and try again.", 429, { "Retry-After": String(limit.retryAfterSeconds) });
  const cfg = getConfig();
  if (!cfg.reviewToken) return fail("Human review is not set up.", 503);
  if (!reviewerAuthorized(req.headers.get("authorization"), cfg.reviewToken)) return fail("That reviewer key is not right.", 401);
  const { id } = await params;
  const store = getStore(cfg.retentionDays);
  const inv = ID_PATTERN.test(id) ? await store.get(id) : undefined;
  if (!inv) return fail("We could not find that report. It may have been deleted.", 404);
  if (inv.status !== "done" || !inv.report) return fail("This check has not finished yet.", 409);
  try {
    const raw = await readBodyWithLimit(req, 4_000);
    const { label, note } = parseDecision(JSON.parse(new TextDecoder().decode(raw)));
    const next = applyReview(inv, label, note);
    await store.put(next);
    logEvent("info", { event: "review_done", id, code: label === inv.report.label ? "kept" : "changed" });
    return NextResponse.json(toPublic(next), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof ValidationError) return fail(e.message, 400);
    if (e instanceof BodyTooLargeError) return fail("That note is too long.", 413);
    return fail("We could not read that request.", 400);
  }
}
