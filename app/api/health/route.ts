import { NextResponse } from "next/server";
import { getConfig } from "../../../lib/config.ts";
import { NO_STORE } from "../../../lib/public.ts";

export async function GET() {
  const cfg = getConfig();
  // Which optional features are on. Booleans only, never keys or handles.
  const features = {
    review: Boolean(cfg.reviewToken),
    transcribe: cfg.mode === "fake" || Boolean(cfg.transcribeModel && cfg.transcribeApiKey),
    imageText: cfg.mode === "fake" || Boolean(cfg.visionModel && cfg.visionApiKey),
  };
  return NextResponse.json({ ok: true, mode: cfg.mode, features }, { headers: NO_STORE });
}
