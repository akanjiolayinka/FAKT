import { createHash, timingSafeEqual } from "node:crypto";
import { downloadCapped, isFresh, type Incoming } from "./core.ts";

const API = "https://api.telegram.org";
/** Telegram's own limit for bots downloading files. */
const TELEGRAM_MAX_DOWNLOAD = 20 * 1024 * 1024;

export function secretMatches(header: string | null, secret: string): boolean {
  if (!secret || !header) return false;
  const a = createHash("sha256").update(header).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

type TgFile = { file_id?: unknown; file_size?: unknown };
type TgMessage = {
  message_id?: unknown;
  /** Unix seconds when the message was sent. */
  date?: unknown;
  chat?: { id?: unknown; type?: unknown };
  text?: unknown;
  caption?: unknown;
  voice?: TgFile;
  audio?: TgFile;
  video_note?: TgFile;
  video?: TgFile;
  photo?: TgFile[];
};

export type TelegramUpdate = { update_id?: unknown; message?: TgMessage };

/** Parses an update into a message for the core handler. Private chats only; everything else is ignored. */
export function parseUpdate(
  update: TelegramUpdate,
  token: string,
  maxBytes: number,
  now = Date.now(),
): { id: string; chatId: string; msg: Omit<Incoming, "channel" | "chatId"> } | null {
  const m = update?.message;
  if (!m || typeof m !== "object" || m.chat?.type !== "private") return null;
  if (!isFresh(m.date, now)) return null; // stale backlog or a replay outside the retry memory
  const chatId = typeof m.chat.id === "number" || typeof m.chat.id === "string" ? String(m.chat.id) : "";
  if (!/^-?\d{1,20}$/.test(chatId) || typeof m.message_id !== "number") return null;
  const id = `${chatId}:${m.message_id}`;
  const audio = m.voice ?? m.audio ?? m.video_note ?? m.video;
  const photo = Array.isArray(m.photo)
    ? [...m.photo].filter((p) => typeof p?.file_size !== "number" || (p.file_size as number) <= maxBytes).pop()
    : undefined;
  const file = audio ?? photo;
  if (file) {
    const size = typeof file.file_size === "number" ? file.file_size : 0;
    if (typeof file.file_id !== "string" || size > Math.min(maxBytes, TELEGRAM_MAX_DOWNLOAD)) {
      return { id, chatId, msg: { tooLarge: true } };
    }
    const fileId = file.file_id;
    return { id, chatId, msg: { file: { kind: audio ? "audio" : "image", download: () => downloadFile(token, fileId, maxBytes) } } };
  }
  return { id, chatId, msg: { text: typeof m.text === "string" ? m.text.slice(0, 20_000) : "" } };
}

async function downloadFile(token: string, fileId: string, maxBytes: number): Promise<Uint8Array> {
  const meta = await fetch(`${API}/bot${token}/getFile`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ file_id: fileId }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await meta.json().catch(() => ({}))) as { ok?: boolean; result?: { file_path?: unknown } };
  const filePath = data?.result?.file_path;
  if (!data?.ok || typeof filePath !== "string" || !/^[A-Za-z0-9_./-]{1,200}$/.test(filePath) || filePath.includes("..")) {
    throw new Error("telegram_file");
  }
  const res = await fetch(`${API}/file/bot${token}/${filePath}`, { signal: AbortSignal.timeout(30_000), redirect: "error" });
  return downloadCapped(res, maxBytes);
}

/** Sends a plain-text reply. Link previews are off so a report link does not pull third-party content. */
export async function sendTelegram(token: string, chatId: string, text: string): Promise<void> {
  const res = await fetch(`${API}/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000), link_preview_options: { is_disabled: true } }),
    signal: AbortSignal.timeout(15_000),
  });
  await res.body?.cancel().catch(() => {});
  if (!res.ok) throw new Error(`telegram_http_${res.status}`);
}
