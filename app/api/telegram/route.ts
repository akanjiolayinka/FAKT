import { NextResponse } from "next/server";
import { getConfig } from "../../../lib/config.ts";
import { BodyTooLargeError, readBodyWithLimit } from "../../../lib/security/body.ts";
import { handleIncoming, SeenIds } from "../../../lib/messaging/core.ts";
import { parseUpdate, secretMatches, sendTelegram, type TelegramUpdate } from "../../../lib/messaging/telegram.ts";
import { logEvent, safeErrorCode } from "../../../lib/log.ts";

const g = globalThis as unknown as { __faktTgSeen?: SeenIds };
const ok = () => new NextResponse(null, { status: 200 });

/**
 * Telegram webhook. Only Telegram knows the secret it sends back in a header, so anyone else gets a 404.
 * Answers at once and checks in the background, so Telegram does not retry while the check runs.
 */
export async function POST(req: Request) {
  const cfg = getConfig();
  if (!cfg.telegramBotToken || !cfg.telegramWebhookSecret || !cfg.publicBaseUrl) return new NextResponse(null, { status: 404 });
  if (!secretMatches(req.headers.get("x-telegram-bot-api-secret-token"), cfg.telegramWebhookSecret)) {
    return new NextResponse(null, { status: 404 });
  }
  let update: TelegramUpdate;
  try {
    update = JSON.parse(new TextDecoder().decode(await readBodyWithLimit(req, 64_000))) as TelegramUpdate;
  } catch (e) {
    return new NextResponse(null, { status: e instanceof BodyTooLargeError ? 413 : 400 });
  }
  const parsed = parseUpdate(update, cfg.telegramBotToken, Math.max(cfg.maxRecordingBytes, cfg.maxUploadBytes));
  g.__faktTgSeen ??= new SeenIds();
  if (!parsed || !g.__faktTgSeen.firstTime(parsed.id)) return ok();
  const send = (text: string) => sendTelegram(cfg.telegramBotToken, parsed.chatId, text);
  void handleIncoming({ channel: "telegram", chatId: parsed.chatId, ...parsed.msg }, send, cfg).catch((e) =>
    logEvent("warn", { event: "chat_failed", step: "telegram", code: safeErrorCode(e) }),
  );
  return ok();
}
