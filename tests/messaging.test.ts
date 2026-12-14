import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { POST as telegramHook } from "../app/api/telegram/route.ts";
import { GET as waVerify, POST as whatsappHook } from "../app/api/whatsapp/route.ts";
import { GET as messagingInfo } from "../app/api/messaging/route.ts";
import { chatKey, formatResult, handleIncoming, SeenIds } from "../lib/messaging/core.ts";
import { isMetaMediaUrl, parseWebhook, signatureValid } from "../lib/messaging/whatsapp.ts";
import { parseUpdate, secretMatches } from "../lib/messaging/telegram.ts";
import { getConfig } from "../lib/config.ts";

const ENV = {
  PUBLIC_BASE_URL: "https://fakt.example",
  TELEGRAM_BOT_TOKEN: "123:abc",
  TELEGRAM_WEBHOOK_SECRET: "tg_secret_0123456789abcdefgh",
  TELEGRAM_BOT_USERNAME: "fakt_test_bot",
  WHATSAPP_ACCESS_TOKEN: "wa-token",
  WHATSAPP_PHONE_NUMBER_ID: "1234567890",
  WHATSAPP_APP_SECRET: "app-secret-0123456789abcdef",
  WHATSAPP_VERIFY_TOKEN: "verify-token-0123456",
  WHATSAPP_DISPLAY_NUMBER: "+234 800 000 0000",
};
const realFetch = globalThis.fetch;
let sent: { url: string; body: Record<string, unknown> }[] = [];
beforeAll(() => Object.assign(process.env, ENV));
afterAll(() => {
  for (const k of Object.keys(ENV)) delete process.env[k];
});
afterEach(() => {
  globalThis.fetch = realFetch;
  sent = [];
});
function captureSends() {
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    sent.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : {} });
    return Response.json({ ok: true });
  }) as typeof fetch;
}
const until = async (cond: () => boolean) => {
  for (let i = 0; i < 100 && !cond(); i++) await Bun.sleep(20);
};

test("chat ids are only ever hashed, per app", () => {
  const k = chatKey("telegram", "42");
  expect(k).not.toContain("42");
  expect(k).not.toBe(chatKey("whatsapp", "42"));
});

test("a text message gets a progress note, then the label, one sentence and the report link", async () => {
  const replies: string[] = [];
  await handleIncoming({ channel: "telegram", chatId: `c${Math.random()}`, text: "Voter registration closes on 30 June at 5pm" }, async (t) => void replies.push(t), getConfig());
  expect(replies[0]).toContain("Checking");
  const last = replies.at(-1)!;
  expect(last).toMatch(/^(SUPPORTED|CONTRADICTED|MISLEADING|INCONCLUSIVE)/);
  expect(last).toMatch(/https:\/\/fakt\.example\/report\/[A-Za-z0-9_-]{22}/);
  expect(last).toContain("demonstration");
});

test("help, private-address links and the per-chat rate limit all get calm replies", async () => {
  const replies: string[] = [];
  const send = async (t: string) => void replies.push(t);
  const chatId = `c${Math.random()}`;
  await handleIncoming({ channel: "telegram", chatId, text: "/start" }, send, getConfig());
  expect(replies[0]).toContain("Send me a message");
  await handleIncoming({ channel: "telegram", chatId, text: "http://169.254.169.254/latest" }, send, getConfig());
  expect(replies.at(-1)).not.toContain("report/");
  for (let i = 0; i < 7; i++) await handleIncoming({ channel: "telegram", chatId, text: `Polling day has been moved to a different date ${i}` }, send, getConfig());
  expect(replies.at(-1)).toContain("Please wait");
});

test("a voice note is transcribed (demo transcript) and the reply says what was heard", async () => {
  const wav = (() => {
    const n = 8000 * 2, b = Buffer.alloc(44 + n, 128);
    b.write("RIFF", 0); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40);
    return new Uint8Array(b);
  })();
  const replies: string[] = [];
  await handleIncoming({ channel: "whatsapp", chatId: `c${Math.random()}`, file: { kind: "audio", download: async () => wav } }, async (t) => void replies.push(t), getConfig());
  expect(replies[0]).toContain("Listening");
  expect(replies.at(-1)).toContain("I checked what was said in the voice note");
});

test("formatResult shows the error for failed checks", () => {
  expect(formatResult({ id: "x", status: "error", error: "We could not open that link." } as never, "https://f")).toBe("We could not open that link.");
});

test("webhook retries are ignored", () => {
  const s = new SeenIds(1000);
  expect(s.firstTime("a", 0)).toBe(true);
  expect(s.firstTime("a", 10)).toBe(false);
  expect(s.firstTime("a", 5000)).toBe(true);
});

test("Telegram: wrong or missing secret gets 404; group chats are ignored; private text is answered", async () => {
  captureSends();
  const post = (body: unknown, secret?: string) =>
    telegramHook(new Request("https://fakt.example/api/telegram", { method: "POST", headers: secret ? { "x-telegram-bot-api-secret-token": secret } : {}, body: JSON.stringify(body) }));
  const update = (type: string, mid: number) => ({ update_id: mid, message: { message_id: mid, date: Math.floor(Date.now() / 1000), chat: { id: 777, type }, text: "Official results will be announced on WhatsApp." } });
  expect((await post(update("private", 1))).status).toBe(404);
  expect((await post(update("private", 1), "wrong_secret_0123456789abcdef")).status).toBe(404);
  expect((await post(update("group", 2), ENV.TELEGRAM_WEBHOOK_SECRET)).status).toBe(200);
  const mid = Math.floor(Math.random() * 1e9);
  expect((await post(update("private", mid), ENV.TELEGRAM_WEBHOOK_SECRET)).status).toBe(200);
  expect((await post(update("private", mid), ENV.TELEGRAM_WEBHOOK_SECRET)).status).toBe(200); // retry
  await until(() => sent.filter((s) => String(s.body.text).includes("/report/")).length > 0);
  const toChat = sent.filter((s) => s.url.endsWith("/sendMessage"));
  expect(toChat.every((s) => s.body.chat_id === "777")).toBe(true);
  expect(toChat.filter((s) => String(s.body.text).includes("/report/")).length).toBe(1);
  expect(secretMatches(null, "x")).toBe(false);
});

test("Telegram: oversized files are refused before download; photos pick the largest allowed size", () => {
  const big = parseUpdate({ message: { message_id: 1, date: Math.floor(Date.now() / 1000), chat: { id: 1, type: "private" }, voice: { file_id: "f", file_size: 50 * 1024 * 1024 } } }, "t", 25 * 1024 * 1024);
  expect(big?.msg.tooLarge).toBe(true);
  const photo = parseUpdate({ message: { message_id: 2, date: Math.floor(Date.now() / 1000), chat: { id: 1, type: "private" }, photo: [{ file_id: "s", file_size: 100 }, { file_id: "m", file_size: 1000 }] } }, "t", 10_000);
  expect(photo?.msg.file?.kind).toBe("image");
});

test("WhatsApp: verification echoes the challenge only for the right token", async () => {
  const v = (q: string) => waVerify(new Request(`https://fakt.example/api/whatsapp?${q}`));
  const good = await v(`hub.mode=subscribe&hub.verify_token=${ENV.WHATSAPP_VERIFY_TOKEN}&hub.challenge=12345`);
  expect(good.status).toBe(200);
  expect(await good.text()).toBe("12345");
  expect((await v("hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1")).status).toBe(403);
  expect((await v(`hub.mode=subscribe&hub.verify_token=${ENV.WHATSAPP_VERIFY_TOKEN}&hub.challenge=<script>`)).status).toBe(403);
});

test("WhatsApp: unsigned or badly signed bodies get 401; signed text messages are answered once", async () => {
  captureSends();
  const id = `wamid.${Math.random()}`;
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ value: { messages: [{ from: "2348000000000", id, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: "Polling day has been moved to a different date." } }] } }] }] });
  const sig = "sha256=" + createHmac("sha256", ENV.WHATSAPP_APP_SECRET).update(body).digest("hex");
  const post = (s?: string) => whatsappHook(new Request("https://fakt.example/api/whatsapp", { method: "POST", headers: s ? { "x-hub-signature-256": s } : {}, body }));
  expect((await post()).status).toBe(401);
  expect((await post("sha256=" + "0".repeat(64))).status).toBe(401);
  expect((await post(sig)).status).toBe(200);
  expect((await post(sig)).status).toBe(200);
  await until(() => sent.some((s) => JSON.stringify(s.body).includes("/report/")));
  const replies = sent.filter((s) => s.url.endsWith("/1234567890/messages"));
  expect(replies.every((s) => s.body.to === "2348000000000" && (s.body.text as { preview_url: boolean }).preview_url === false)).toBe(true);
  expect(replies.filter((s) => JSON.stringify(s.body).includes("/report/")).length).toBe(1);
  expect(signatureValid(new Uint8Array([1]), "sha256=zz", "k")).toBe(false);
});

test("WhatsApp: media URLs must be Meta hosts over https; status-only bodies are ignored", () => {
  expect(isMetaMediaUrl("https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1")).toBe(true);
  expect(isMetaMediaUrl("http://lookaside.fbsbx.com/x")).toBe(false);
  expect(isMetaMediaUrl("https://fbsbx.com.evil.example/x")).toBe(false);
  expect(isMetaMediaUrl("https://169.254.169.254/x")).toBe(false);
  expect(parseWebhook({ object: "whatsapp_business_account", entry: [{ changes: [{ value: {} }] }] }, "t", 1)).toEqual([]);
});

test("the /chat info only names apps that are fully set up, and never returns keys", async () => {
  const info = (await (await messagingInfo()).json()) as Record<string, unknown>;
  expect(info).toEqual({ telegram: "fakt_test_bot", whatsapp: "+234 800 000 0000" });
  delete process.env.PUBLIC_BASE_URL;
  expect(await (await messagingInfo()).json()).toEqual({ telegram: null, whatsapp: null });
  process.env.PUBLIC_BASE_URL = ENV.PUBLIC_BASE_URL;
});
