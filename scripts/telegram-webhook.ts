/**
 * Points your Telegram bot at this server. Run once after deploying, with the env vars set:
 *   bun run telegram:webhook
 * Uses PUBLIC_BASE_URL, TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET. Prints Telegram's answer, never the token.
 */
import { getConfig } from "../lib/config.ts";

const cfg = getConfig();
if (!cfg.publicBaseUrl || !cfg.telegramBotToken || !cfg.telegramWebhookSecret) {
  console.error("Set PUBLIC_BASE_URL (https), TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET (24+ of A-Z a-z 0-9 _ -) first.");
  process.exit(1);
}
const res = await fetch(`https://api.telegram.org/bot${cfg.telegramBotToken}/setWebhook`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    url: `${cfg.publicBaseUrl}/api/telegram`,
    secret_token: cfg.telegramWebhookSecret,
    allowed_updates: ["message"],
    drop_pending_updates: true,
    max_connections: 20,
  }),
});
const data = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
console.log(data.ok ? `Webhook set to ${cfg.publicBaseUrl}/api/telegram` : `Telegram said: ${data.description ?? res.status}`);
process.exit(data.ok ? 0 : 1);
