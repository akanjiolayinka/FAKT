import { createHmac, timingSafeEqual } from "node:crypto";
import { downloadCapped, isFresh, type Incoming } from "./core.ts";

export const GRAPH = "https://graph.facebook.com/v21.0";

/** Meta signs every webhook body with the app secret: `X-Hub-Signature-256: sha256=<hex>`. */
export function signatureValid(raw: Uint8Array, header: string | null, appSecret: string): boolean {
  if (!appSecret || !header) return false;
  const m = /^sha256=([0-9a-f]{64})$/i.exec(header.trim());
  if (!m) return false;
  const expected = createHmac("sha256", appSecret).update(raw).digest();
  return timingSafeEqual(Buffer.from(m[1], "hex"), expected);
}

type WaMessage = { from?: unknown; id?: unknown; timestamp?: unknown; type?: unknown; text?: { body?: unknown }; audio?: { id?: unknown }; image?: { id?: unknown }; video?: { id?: unknown } };
export type WhatsAppBody = { object?: unknown; entry?: { changes?: { value?: { messages?: WaMessage[] } }[] }[] };

/** Every message in a webhook body. Status updates (sent, read) carry no messages and are ignored. */
export function parseWebhook(
  body: WhatsAppBody,
  token: string,
  maxBytes: number,
  now = Date.now(),
): { id: string; chatId: string; msg: Omit<Incoming, "channel" | "chatId"> }[] {
  if (body?.object !== "whatsapp_business_account" || !Array.isArray(body.entry)) return [];
  const out: { id: string; chatId: string; msg: Omit<Incoming, "channel" | "chatId"> }[] = [];
  for (const e of body.entry.slice(0, 10)) {
    for (const c of (Array.isArray(e?.changes) ? e.changes : []).slice(0, 10)) {
      for (const m of (Array.isArray(c?.value?.messages) ? c.value.messages : []).slice(0, 10)) {
        const from = typeof m?.from === "string" && /^\d{5,20}$/.test(m.from) ? m.from : "";
        const id = typeof m?.id === "string" && m.id.length <= 200 ? m.id : "";
        // Meta's signature has no timestamp, so the message time is what stops an old signed body being replayed.
        if (!from || !id || !isFresh(m.timestamp, now)) continue;
        const media = m.type === "audio" ? m.audio : m.type === "video" ? m.video : m.type === "image" ? m.image : undefined;
        if (media && typeof media.id === "string" && /^\d{1,40}$/.test(media.id)) {
          const mediaId = media.id;
          out.push({ id, chatId: from, msg: { file: { kind: m.type === "image" ? "image" : "audio", download: () => downloadMedia(token, mediaId, maxBytes) } } });
        } else {
          out.push({ id, chatId: from, msg: { text: m.type === "text" && typeof m.text?.body === "string" ? m.text.body.slice(0, 20_000) : "" } });
        }
      }
    }
  }
  return out;
}

/** Media URLs come from Meta's API, but are still checked: https and a Meta media host only. */
export function isMetaMediaUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.username && !u.password && /(^|\.)(fbsbx\.com|whatsapp\.net|fbcdn\.net)$/i.test(u.hostname);
  } catch {
    return false;
  }
}

async function downloadMedia(token: string, mediaId: string, maxBytes: number): Promise<Uint8Array> {
  const auth = { authorization: `Bearer ${token}` };
  const meta = await fetch(`${GRAPH}/${mediaId}`, { headers: auth, signal: AbortSignal.timeout(15_000) });
  const data = (await meta.json().catch(() => ({}))) as { url?: unknown; file_size?: unknown };
  if (!meta.ok || !isMetaMediaUrl(data.url)) throw new Error("whatsapp_media");
  if (typeof data.file_size === "number" && data.file_size > maxBytes) throw new Error("whatsapp_media_large");
  const res = await fetch(data.url, { headers: auth, signal: AbortSignal.timeout(30_000), redirect: "error" });
  return downloadCapped(res, maxBytes);
}

export async function sendWhatsApp(token: string, phoneNumberId: string, to: string, text: string): Promise<void> {
  const res = await fetch(`${GRAPH}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: text.slice(0, 4000), preview_url: false } }),
    signal: AbortSignal.timeout(15_000),
  });
  await res.body?.cancel().catch(() => {});
  if (!res.ok) throw new Error(`whatsapp_http_${res.status}`);
}
