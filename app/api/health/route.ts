import { NextResponse } from "next/server";
import { getConfig } from "../../../lib/config.ts";
import { NO_STORE } from "../../../lib/public.ts";

export async function GET() {
  const cfg = getConfig();
  return NextResponse.json({ ok: true, mode: cfg.mode }, { headers: NO_STORE });
}
