import { NextResponse } from "next/server";
import { getConfig } from "../../../lib/config.ts";
import { getStore } from "../../../lib/store.ts";
import { clientKey } from "../../../lib/security/ratelimit.ts";
import { getReadLimiter } from "../../../lib/deps.ts";
import { NO_STORE } from "../../../lib/public.ts";

/** Aggregate counts for the dashboard. Counts only: no text, hashes or report ids. */
export async function GET(req: Request) {
  const limit = getReadLimiter().take(clientKey(req.headers));
  if (!limit.ok) {
    return NextResponse.json({ error: "Please wait a moment and try again." }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(limit.retryAfterSeconds) } });
  }
  const cfg = getConfig();
  const s = await getStore(cfg.retentionDays).summary();
  return NextResponse.json({ ...s, retentionDays: cfg.retentionDays, mode: cfg.mode }, { headers: NO_STORE });
}
