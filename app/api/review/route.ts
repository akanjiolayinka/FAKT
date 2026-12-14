import { NextResponse } from "next/server";
import { getConfig } from "../../../lib/config.ts";
import { getStore } from "../../../lib/store.ts";
import { clientKey } from "../../../lib/security/ratelimit.ts";
import { getReadLimiter } from "../../../lib/deps.ts";
import { NO_STORE, toPublic } from "../../../lib/public.ts";
import { reviewerAuthorized } from "../../../lib/review.ts";

/** Reviewer only: reports waiting for a person, oldest first. */
export async function GET(req: Request) {
  const limit = getReadLimiter().take(clientKey(req.headers));
  if (!limit.ok) {
    return NextResponse.json({ error: "Please wait a moment and try again." }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(limit.retryAfterSeconds) } });
  }
  const cfg = getConfig();
  if (!cfg.reviewToken) return NextResponse.json({ error: "Human review is not set up." }, { status: 503, headers: NO_STORE });
  if (!reviewerAuthorized(req.headers.get("authorization"), cfg.reviewToken)) {
    return NextResponse.json({ error: "That reviewer key is not right." }, { status: 401, headers: NO_STORE });
  }
  const items = await getStore(cfg.retentionDays).reviewQueue(50);
  return NextResponse.json({ items: items.map((inv) => toPublic(inv)) }, { headers: NO_STORE });
}
