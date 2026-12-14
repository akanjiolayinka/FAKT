import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { POST as telegramHook } from "../app/api/telegram/route.ts";
import { GET as waVerify, POST as whatsappHook } from "../app/api/whatsapp/route.ts";
import { handleIncoming, isFresh, MAX_MESSAGE_AGE_SECONDS, SeenIds } from "../lib/messaging/core.ts";
import { parseUpdate, sendTelegram } from "../lib/messaging/telegram.ts";
import { parseWebhook, sendWhatsApp } from "../lib/messaging/whatsapp.ts";
import { getConfig } from "../lib/config.ts";
import { setLogSink } from "../lib/log.ts";

const ENV = {
  PUBLIC_BASE_URL: "https://fakt.example",
  TELEGRAM_BOT_TOKEN: "999:secret-bot-token",
  TELEGRAM_WEBHOOK_SECRET: "tg_secret_0123456789abcdefgh",
  WHATSAPP_ACCESS_TOKEN: "wa-secret-token",
  WHATSAPP_PHONE_NUMBER_ID: "1234567890",
  WHATSAPP_APP_SECRET: "app-secret-0123456789abcdef",
  WHATSAPP_VERIFY_TOKEN: "verify-token-0123456",
};
const realFetch = globalThis.fetch;
type Call = { url: string; init?: RequestInit };
let calls: Call[] = [];
beforeAll(() => Object.assign(process.env, ENV));
afterAll(() => {
  for (const k of Object.keys(ENV)) delete process.env[k];
});
afterEach(() => {
  globalThis.fetch = realFetch;
  calls = [];
});
function fakeFetch(answer: (url: string) => Response | Promise<Response>) {
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return answer(String(url));
  }) as typeof fetch;
}
const nowS = () => Math.floor(Date.now() / 1000);
const rid = () => Math.floor(Math.random() * 1e9);
const tg = (body: unknown, secret = ENV.TELEGRAM_WEBHOOK_SECRET) =>
  telegramHook(new Request("https://fakt.example/api/telegram", { method: "POST", headers: { "x-telegram-bot-api-secret-token": secret }, body: typeof body === "string" ? body : JSON.stringify(body) }));
const waBody = (ts: string, text = "Polling day has been moved to a different date.") =>
  JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ value: { messages: [{ from: "2348000000001", id: `wamid.${rid()}`, timestamp: ts, type: "text", text: { body: text } }] } }] }] });
const sign = (b: string) => "sha256=" + createHmac("sha256", ENV.WHATSAPP_APP_SECRET).update(b).digest("hex");
const wa = (b: string, sig = sign(b)) => whatsappHook(new Request("https://fakt.example/api/whatsapp", { method: "POST", headers: { "x-hub-signature-256": sig }, body: b }));

test("message age: recent passes; old, far-future, missing or malformed times fail closed", () => {
  const now = 1_800_000_000_000;
  const s = now / 1000;
  expect(isFresh(s - 10, now)).toBe(true);
  expect(isFresh(String(s - 10), now)).toBe(true);
  expect(isFresh(s - MAX_MESSAGE_AGE_SECONDS - 1, now)).toBe(false);
  expect(isFresh(s + 3600, now)).toBe(false);
  for (const bad of [undefined, null, "", "12abc", NaN, {}, "1e9"]) expect(isFresh(bad, now)).toBe(false);
});

test("Telegram: stale or undated updates are ignored (no replay after the retry memory is gone)", () => {
  const base = { message_id: 1, chat: { id: 5, type: "private" }, text: "hi" };
  expect(parseUpdate({ message: { ...base, date: nowS() - 2 * MAX_MESSAGE_AGE_SECONDS } }, "t", 1000)).toBeNull();
  expect(parseUpdate({ message: base }, "t", 1000)).toBeNull();
  expect(parseUpdate({ message: { ...base, date: nowS() } }, "t", 1000)?.msg.text).toBe("hi");
});

test("WhatsApp: a correctly signed but old body is accepted with 200 and never answered", async () => {
  fakeFetch(() => Response.json({}));
  const old = waBody(String(nowS() - 2 * MAX_MESSAGE_AGE_SECONDS));
  expect(parseWebhook(JSON.parse(old), "t", 1)).toEqual([]);
  expect((await wa(old)).status).toBe(200);
  await Bun.sleep(50);
  expect(calls.length).toBe(0);
});

test("webhooks fail closed when their secret is not set", async () => {
  const saved = { ...process.env };
  try {
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
    expect((await tg({ message: {} })).status).toBe(404);
    process.env.TELEGRAM_WEBHOOK_SECRET = "short"; // invalid secrets count as unset
    expect((await tg({ message: {} }, "short")).status).toBe(404);
    delete process.env.WHATSAPP_APP_SECRET;
    const b = waBody(String(nowS()));
    expect((await wa(b, "sha256=" + createHmac("sha256", "").update(b).digest("hex"))).status).toBe(404);
    expect((await waVerify(new Request(`https://fakt.example/api/whatsapp?hub.mode=subscribe&hub.verify_token=${ENV.WHATSAPP_VERIFY_TOKEN}&hub.challenge=1`))).status).toBe(404);
  } finally {
    Object.assign(process.env, ENV, { TELEGRAM_WEBHOOK_SECRET: saved.TELEGRAM_WEBHOOK_SECRET ?? ENV.TELEGRAM_WEBHOOK_SECRET });
  }
});

test("WhatsApp verify token: a prefix, a longer value or a missing token are refused", async () => {
  const v = (tok: string | null) =>
    waVerify(new Request(`https://fakt.example/api/whatsapp?hub.mode=subscribe${tok === null ? "" : `&hub.verify_token=${tok}`}&hub.challenge=42`));
  expect((await v(ENV.WHATSAPP_VERIFY_TOKEN)).status).toBe(200);
  expect((await v(ENV.WHATSAPP_VERIFY_TOKEN.slice(0, -1))).status).toBe(403);
  expect((await v(ENV.WHATSAPP_VERIFY_TOKEN + "x")).status).toBe(403);
  expect((await v(null)).status).toBe(403);
});

test("oversized webhook bodies are refused (413) before parsing", async () => {
  expect((await tg("x".repeat(70_000))).status).toBe(413);
  const big = "x".repeat(300_000);
  expect((await wa(big)).status).toBe(413);
  expect((await tg("{not json")).status).toBe(400);
});

test("a chat that floods the bot stops getting replies (help and errors included)", async () => {
  const replies: string[] = [];
  const chatId = `flood${rid()}`;
  for (let i = 0; i < 30; i++) await handleIncoming({ channel: "telegram", chatId, text: "hi" }, async (t) => void replies.push(t), getConfig());
  expect(replies.length).toBeLessThanOrEqual(12);
  expect(replies.length).toBeGreaterThan(0);
});

test("the retry memory keeps only hashes, never chat ids or WhatsApp ids", () => {
  const s = new SeenIds();
  s.firstTime("777000111:5");
  s.firstTime("wamid.HBgNMjM0ODAwMDAwMDAwMQ==");
  const keys = [...(s as unknown as { seen: Map<string, number> }).seen.keys()].join(" ");
  expect(keys).not.toContain("777000111");
  expect(keys).not.toContain("wamid");
  expect(s.firstTime("777000111:5")).toBe(false);
});

test("Telegram: a failed download never puts the bot token in logs or replies", async () => {
  const lines: string[] = [];
  const restore = setLogSink((_l, line) => void lines.push(line));
  try {
    fakeFetch((url) => {
      throw new TypeError(`fetch failed for ${url}`);
    });
    const parsed = parseUpdate({ message: { message_id: 1, date: nowS(), chat: { id: 5, type: "private" }, voice: { file_id: "abc", file_size: 10 } } }, ENV.TELEGRAM_BOT_TOKEN, 1_000_000)!;
    const replies: string[] = [];
    await handleIncoming({ channel: "telegram", chatId: `dl${rid()}`, ...parsed.msg }, async (t) => void replies.push(t), getConfig());
    expect(calls.some((c) => c.url.includes(ENV.TELEGRAM_BOT_TOKEN))).toBe(true); // the download was tried
    expect(replies.join("\n")).not.toContain(ENV.TELEGRAM_BOT_TOKEN);
    expect(replies.at(-1)).toContain("Something went wrong");
    expect(lines.join("\n")).not.toContain(ENV.TELEGRAM_BOT_TOKEN);
    expect(lines.join("\n")).not.toContain("api.telegram.org");
  } finally {
    restore();
  }
});

test("WhatsApp: the access token is never sent to a media URL outside Meta, and oversized media is not downloaded", async () => {
  const getMedia = async (meta: Record<string, unknown>) => {
    fakeFetch((url) => (url.startsWith("https://graph.facebook.com/") ? Response.json(meta) : new Response(new Uint8Array(10))));
    const [m] = parseWebhook(JSON.parse(waBody(String(nowS())).replace('"type":"text","text":{"body":"Polling day has been moved to a different date."}', '"type":"image","image":{"id":"123"}')), ENV.WHATSAPP_ACCESS_TOKEN, 1000);
    await expect(m.msg.file!.download()).rejects.toThrow();
    return calls.map((c) => c.url);
  };
  expect(await getMedia({ url: "https://attacker.example/x" })).toEqual(["https://graph.facebook.com/v21.0/123"]);
  calls = [];
  expect(await getMedia({ url: "http://lookaside.fbsbx.com/x" })).toEqual(["https://graph.facebook.com/v21.0/123"]);
  calls = [];
  expect(await getMedia({ url: "https://lookaside.fbsbx.com/x", file_size: 5000 })).toEqual(["https://graph.facebook.com/v21.0/123"]);
});

test("WhatsApp: a media download over the cap is cut off even when the size was not announced", async () => {
  fakeFetch((url) => (url.startsWith("https://graph.facebook.com/") ? Response.json({ url: "https://lookaside.fbsbx.com/x" }) : new Response(new Uint8Array(5000))));
  const [m] = parseWebhook(JSON.parse(waBody(String(nowS())).replace('"type":"text","text":{"body":"Polling day has been moved to a different date."}', '"type":"audio","audio":{"id":"9"}')), "t", 1000);
  await expect(m.msg.file!.download()).rejects.toThrow();
  const media = calls.find((c) => c.url.startsWith("https://lookaside"));
  expect(media?.init?.redirect).toBe("error");
});

test("replies are plain text: no Telegram parse_mode, no WhatsApp link previews", async () => {
  fakeFetch(() => Response.json({ ok: true }));
  const hostile = "<b>x</b> *bold* [link](https://evil.example) `code`";
  await sendTelegram("t", "5", hostile);
  await sendWhatsApp("t", "1234567890", "2348000000001", hostile);
  const tgBody = JSON.parse(String(calls[0].init!.body));
  expect(tgBody.parse_mode).toBeUndefined();
  expect(tgBody.text).toBe(hostile);
  expect(tgBody.link_preview_options).toEqual({ is_disabled: true });
  const waSent = JSON.parse(String(calls[1].init!.body));
  expect(waSent.text.preview_url).toBe(false);
});

test("a chat voice note whose header understates its length is refused and the real length is charged", async () => {
  const n = 8000 * 2; // 2 s of 8 kHz 8-bit mono, so the header says 2 seconds
  const b = Buffer.alloc(44 + n, 128);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40);
  const wav = new Uint8Array(b);
  fakeFetch(() => Response.json({ text: "Polling day has been moved to a different date, share this now.", duration: 600 }));
  const cfg = { ...getConfig(), mode: "live" as const, transcribeModel: "whisper-large-v3", transcribeBaseUrl: "https://stt.example/v1", transcribeApiKey: "k" };
  const { getTextCaps } = await import("../lib/deps.ts");
  const before = getTextCaps(cfg).stt.total;
  const replies: string[] = [];
  await handleIncoming({ channel: "whatsapp", chatId: `lie${rid()}`, file: { kind: "audio", download: async () => wav } }, async (t) => void replies.push(t), cfg);
  expect(calls.map((c) => c.url)).toEqual(["https://stt.example/v1/audio/transcriptions"]);
  expect(replies.at(-1)).toContain("longer than its file says");
  expect(replies.join("\n")).not.toContain("/report/");
  expect(getTextCaps(cfg).stt.total - before).toBeGreaterThanOrEqual(598);
});
