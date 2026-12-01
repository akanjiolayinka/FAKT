import { NextResponse } from "next/server";
import { getConfig } from "../../../../lib/config.ts";
import { getStore, ID_PATTERN } from "../../../../lib/store.ts";
import { sameOrigin } from "../../../../lib/security/origin.ts";
import { NO_STORE, toPublic } from "../../../../lib/public.ts";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const inv = ID_PATTERN.test(id) ? await getStore(getConfig().retentionDays).get(id) : undefined;
  if (!inv) {
    return NextResponse.json({ error: "We could not find that report. It may have been deleted." }, { status: 404, headers: NO_STORE });
  }
  return NextResponse.json(toPublic(inv), { headers: NO_STORE });
}

export async function DELETE(req: Request, { params }: Ctx) {
  if (!sameOrigin(req.headers)) return NextResponse.json({ error: "Not allowed." }, { status: 403, headers: NO_STORE });
  const { id } = await params;
  const ok = ID_PATTERN.test(id) ? await getStore(getConfig().retentionDays).delete(id) : false;
  return NextResponse.json({ deleted: ok }, { status: ok ? 200 : 404, headers: NO_STORE });
}
