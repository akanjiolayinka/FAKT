import { NextResponse } from "next/server";
import { getConfig } from "../../../lib/config.ts";
import { NO_STORE } from "../../../lib/public.ts";

/** Which chat apps FAKT answers on, for the /chat page. Only public handles, never keys. */
export async function GET() {
  const cfg = getConfig();
  const telegram = cfg.telegramBotToken && cfg.telegramWebhookSecret && cfg.publicBaseUrl && cfg.telegramBotUsername ? cfg.telegramBotUsername : null;
  const whatsapp =
    cfg.whatsappAccessToken && cfg.whatsappPhoneNumberId && cfg.whatsappAppSecret && cfg.whatsappVerifyToken && cfg.publicBaseUrl && cfg.whatsappDisplayNumber
      ? cfg.whatsappDisplayNumber
      : null;
  return NextResponse.json({ telegram, whatsapp }, { headers: NO_STORE });
}
