import { NextResponse } from "next/server";
import { getConfig } from "../../../lib/config.ts";
import { BodyTooLargeError, readBodyWithLimit } from "../../../lib/security/body.ts";
import { handleIncoming, SeenIds } from "../../../lib/messaging/core.ts";
import { parseWebhook, sendWhatsApp, signatureValid, type WhatsAppBody } from "../../../lib/messaging/whatsapp.ts";
import { secretMatches } from "../../../lib/messaging/telegram.ts";
import { logEvent, safeErrorCode } from "../../../lib/log.ts";

const g = globalThis as unknown as { __faktWaSeen?: SeenIds };

function configured() {
  const cfg = getConfig();
  return cfg.whatsappAccessToken && cfg.whatsappPhoneNumberId && cfg.whatsappAppSecret && cfg.whatsappVerifyToken && cfg.publicBaseUrl ? cfg : null;
}

/** Meta's one-time check when the webhook is registered: echo the challenge if the verify token matches. */
export async function GET(req: Request) {
  const cfg = configured();
  if (!cfg) return new NextResponse(null, { status: 404 });
  const q = new URL(req.url).searchParams;
  const challenge = q.get("hub.challenge") ?? "";
  if (q.get("hub.mode") !== "subscribe" || !secretMatches(q.get("hub.verify_token"), cfg.whatsappVerifyToken) ||!/^[A-Za-z0-9_-]{1,100}$/.test(challenge)) {
    return new NextResponse(null, { status: 403 });
  }
  return new NextResponse(challenge, { status: 200, headers: { "content-type": "text/plain" } });
}

/** WhatsApp Cloud API webhook. The body must carry Meta's signature; answers at once and checks in the background. */
export async function POST(req: Request) {
  const cfg = configured();
  if (!cfg) return new NextResponse(null, { status: 404 });
  let raw: Uint8Array;
  try {
    raw = await readBodyWithLimit(req, 256_000);
  } catch (e) {
    return new NextResponse(null, { status: e instanceof BodyTooLargeError ? 413 : 400 });
  }
  if (!signatureValid(raw, req.headers.get("x-hub-signature-256"), cfg.whatsappAppSecret)) return new NextResponse(null, { status: 401 });
  let body: WhatsAppBody;
  try {
    body = JSON.parse(new TextDecoder().decode(raw)) as WhatsAppBody;
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  g.__faktWaSeen ??= new SeenIds();
  for (const m of parseWebhook(body, cfg.whatsappAccessToken, Math.max(cfg.maxRecordingBytes, cfg.maxUploadBytes))) {
    if (!g.__faktWaSeen.firstTime(m.id)) continue;
    const send = (text: string) => sendWhatsApp(cfg.whatsappAccessToken, cfg.whatsappPhoneNumberId, m.chatId, text);
    void handleIncoming({ channel: "whatsapp", chatId: m.chatId, ...m.msg }, send, cfg).catch((e) =>
      logEvent("warn", { event: "chat_failed", step: "whatsapp", code: safeErrorCode(e) }),
    );
  }
  return new NextResponse(null, { status: 200 });
}
