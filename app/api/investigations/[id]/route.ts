import { NextResponse } from "next/server";
import { getConfig } from "../../../../lib/config.ts";
import { getStore, ID_PATTERN, verifyDeleteToken } from "../../../../lib/store.ts";
import { sameOrigin } from "../../../../lib/security/origin.ts";
import { clientKey } from "../../../../lib/security/ratelimit.ts";
import { getReadLimiter } from "../../../../lib/deps.ts";
import { NO_STORE, toPublic } from "../../../../lib/public.ts";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const limit = getReadLimiter().take(clientKey(req.headers));
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Please wait a moment and try again." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }
  const { id } = await params;
  const cfg = getConfig();
  const inv = ID_PATTERN.test(id) ? await getStore(cfg.retentionDays).get(id) : undefined;
  if (!inv) {
    return NextResponse.json({ error: "We could not find that report. It may have been deleted." }, { status: 404, headers: NO_STORE });
  }
  return NextResponse.json(toPublic(inv, cfg.dev), { headers: NO_STORE });
}

export async function DELETE(req: Request, { params }: Ctx) {
  if (!sameOrigin(req.headers)) return NextResponse.json({ error: "Not allowed." }, { status: 403, headers: NO_STORE });
  const limit = getReadLimiter().take(clientKey(req.headers));
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Please wait a moment and try again." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }
  const { id } = await params;
  if (!ID_PATTERN.test(id)) {
    return NextResponse.json({ error: "We could not find that report. It may have been deleted." }, { status: 404, headers: NO_STORE });
  }
  const store = getStore(getConfig().retentionDays);
  const inv = await store.get(id);
  if (!inv) {
    return NextResponse.json({ error: "We could not find that report. It may have been deleted." }, { status: 404, headers: NO_STORE });
  }
  if (!verifyDeleteToken(inv, req.headers.get("x-delete-token"))) {
    return NextResponse.json({ error: "You do not have permission to delete this report." }, { status: 403, headers: NO_STORE });
  }
  const ok = await store.delete(id);
  return NextResponse.json({ deleted: ok }, { status: ok ? 200 : 404, headers: NO_STORE });
}
