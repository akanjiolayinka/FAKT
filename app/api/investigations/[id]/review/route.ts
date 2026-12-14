import { NextResponse } from "next/server";
import { getConfig } from "../../../../../lib/config.ts";
import { getStore, ID_PATTERN } from "../../../../../lib/store.ts";
import { sameOrigin } from "../../../../../lib/security/origin.ts";
import { clientKey } from "../../../../../lib/security/ratelimit.ts";
import { getLimiter } from "../../../../../lib/deps.ts";
import { NO_STORE } from "../../../../../lib/public.ts";
import { requested } from "../../../../../lib/review.ts";

type Ctx = { params: Promise<{ id: string }> };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

/** A reader asks for a person to check this report. Shares the check rate limit, so it cannot be spammed. */
export async function POST(req: Request, { params }: Ctx) {
  if (!sameOrigin(req.headers)) return fail("That request came from somewhere we do not accept.", 403);
  if (!getLimiter().take(clientKey(req.headers)).ok) return fail("Please wait a moment and try again.", 429);
  const cfg = getConfig();
  if (!cfg.reviewToken) return fail("Human review is not available right now.", 503);
  const { id } = await params;
  const store = getStore(cfg.retentionDays);
  const inv = ID_PATTERN.test(id) ? await store.get(id) : undefined;
  if (!inv) return fail("We could not find that report. It may have been deleted.", 404);
  if (inv.status !== "done" || !inv.report) return fail("This check has not finished yet.", 409);
  if (inv.report.demo) return fail("Demo reports are not reviewed.", 409);
  if (!inv.review) {
    inv.review = requested();
    await store.put(inv);
  }
  return NextResponse.json({ review: inv.review }, { headers: NO_STORE });
}
