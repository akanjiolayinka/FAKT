import { createHash } from "node:crypto";
import type { Config } from "../config.ts";
import { getDeps, getImageReader, getLimiter, getTextCaps, getTextLimiter, getTranscriber, NotConfigured } from "../deps.ts";
import { createInvestigation, runInvestigation } from "../pipeline/run.ts";
import { inspectImage, detectType, UploadError } from "../security/upload.ts";
import { detectRecording, inspectRecording } from "../security/recording.ts";
import { parsePublicUrl, UnsafeUrlError } from "../security/ssrf.ts";
import { parseCreateRequest, ValidationError } from "../validate.ts";
import { prepareExtractedText, textSha256 } from "../media/text.ts";
import { logEvent, safeErrorCode } from "../log.ts";
import { LABELS, type Input, type Investigation, type Media } from "../types.ts";
import { RateLimiter } from "../security/ratelimit.ts";

/**
 * Messages older than this are ignored. It matches the retry memory below, so a captured webhook body
 * cannot be replayed once its id has been forgotten (or after a restart wipes that memory).
 */
export const MAX_MESSAGE_AGE_SECONDS = 60 * 60;

/** True when a provider's unix-seconds send time is recent (and not far in the future). Missing or bad times fail closed. */
export function isFresh(unixSeconds: unknown, now = Date.now()): boolean {
  const t = typeof unixSeconds === "string" && /^\d{1,12}$/.test(unixSeconds) ? Number(unixSeconds) : unixSeconds;
  if (typeof t !== "number" || !Number.isFinite(t)) return false;
  const age = now / 1000 - t;
  return age <= MAX_MESSAGE_AGE_SECONDS && age >= -300;
}

const gm = globalThis as unknown as { __faktChatFlood?: RateLimiter };
/** Caps every incoming message per chat (help, errors, oversized files too), so one chat cannot make the bot send without limit. */
function floodLimiter(): RateLimiter {
  gm.__faktChatFlood ??= new RateLimiter(12, 1 / 5);
  return gm.__faktChatFlood;
}

export type Channel = "telegram" | "whatsapp";

/** One message from a chat app, already authenticated by its webhook. */
export type Incoming = {
  channel: Channel;
  /** The chat's id on that app. Only ever hashed for rate limiting; never logged or stored. */
  chatId: string;
  text?: string;
  /** Downloads the attached voice note, recording or photo, capped by the caller. */
  file?: { kind: "audio" | "image"; download: () => Promise<Uint8Array> };
  /** The app said the file is over our limit, so it was not downloaded. */
  tooLarge?: boolean;
};

export type Send = (text: string) => Promise<void>;

/** The chat id is never kept; a one-way hash keys the rate limit. */
export function chatKey(channel: Channel, chatId: string): string {
  return `${channel}:${createHash("sha256").update(`fakt-chat\0${channel}\0${chatId}`).digest("hex").slice(0, 32)}`;
}

export const HELP =
  "Send me a message, a link, a voice note or a screenshot about the elections and I will check it against official sources and the news.\n\n" +
  "You get a short answer and a link to the full report with every source. FAKT is automated and can be wrong, so open the report before you share.";

const URL_ONLY = /^https?:\/\/\S+$/i;
const firstSentences = (s: string, n: number) => (s.match(/[^.!?]+[.!?]+/g) ?? [s]).slice(0, n).join(" ").trim();

/** The chat reply: the label in words, one plain sentence, where the text came from, and the full report. */
export function formatResult(inv: Investigation, baseUrl: string): string {
  if (inv.status === "error" || !inv.report) return inv.error ?? "Something went wrong while checking this. Please try again.";
  const r = inv.report;
  const lines = [`${LABELS[r.label].toUpperCase()}`, firstSentences(r.summary, 1)];
  if (inv.input.textFrom === "transcript") lines.push(`\nI checked what was said in the voice note: "${clip(inv.input.text ?? "", 160)}"`);
  if (inv.input.textFrom === "image_text") lines.push(`\nI checked the words in the picture: "${clip(inv.input.text ?? "", 160)}"`);
  if (r.demo) lines.push("\nThis is a demonstration answer with sample sources.");
  lines.push(`\nSources and details: ${baseUrl}/report/${inv.id}`);
  lines.push("Automated check. Open the report to see the evidence before you share.");
  return lines.join("\n");
}

function clip(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
}

/** Turns a file into text for the check, the same way /api/media does when the person asks for the words. */
async function wordsFromFile(file: NonNullable<Incoming["file"]>, cfg: Config, key: string): Promise<{ text: string; media: Media } | string> {
  if (!getTextLimiter().take(key).ok) return "Please wait a minute before sending another file.";
  const caps = getTextCaps(cfg);
  const bytes = await file.download();
  if (file.kind === "image") {
    const reader = getImageReader(cfg);
    if (!reader) return "I cannot read pictures right now. Please type the message instead.";
    if (!detectType(bytes)) return "I can read JPEG, PNG or WebP pictures.";
    if (!caps.ocr.allowed()) return "FAKT is very busy right now. Please try again later.";
    const img = inspectImage(bytes, cfg.maxUploadBytes);
    caps.ocr.add(1);
    const mime = img.type === "jpeg" ? "image/jpeg" : img.type === "png" ? "image/png" : "image/webp";
    const { text } = prepareExtractedText((await reader.readText(img.cleaned, mime)).text, cfg.maxInputChars);
    if (text.length < 8) return "I could not find words to check in that picture. Please type the message instead.";
    return {
      text,
      media: { type: img.type, sha256: img.sha256, cleanedSha256: img.cleanedSha256, removed: img.removed, extracted: { kind: "image_text", sha256: textSha256(text), chars: text.length } },
    };
  }
  const stt = getTranscriber(cfg);
  if (!stt) return "I cannot listen to voice notes right now. Please type the message instead.";
  if (!detectRecording(bytes)) return "I could not open that recording.";
  const rec = inspectRecording(bytes, cfg.maxRecordingBytes, cfg.maxRecordingSeconds);
  if (!caps.stt.allowed()) return "FAKT is very busy right now. Please try again later.";
  caps.stt.add(rec.durationSeconds);
  const heard = await stt.transcribe(bytes, rec.type);
  // Same rule as /api/media: the length came from the container header, which the sender controls. If the
  // provider heard more, charge the real length to the daily cap and refuse the result.
  if (heard.seconds !== undefined && heard.seconds > rec.durationSeconds + 2) {
    caps.stt.add(Math.ceil(heard.seconds - rec.durationSeconds));
    return "This recording is longer than its file says, so I cannot use it. Try saving it again.";
  }
  const { text } = prepareExtractedText(heard.text, cfg.maxInputChars);
  if (text.length < 8) return "I could not hear anything to check in that recording. Please type the message instead.";
  return {
    text,
    media: { type: rec.type, sha256: rec.sha256, cleanedSha256: rec.cleanedSha256, removed: [], durationSeconds: rec.durationSeconds, extracted: { kind: "transcript", sha256: textSha256(text), chars: text.length } },
  };
}

/**
 * Handles one chat message end to end: help, rate limit, file to text, the normal check, and the reply.
 * Never throws; every failure becomes a calm reply.
 */
export async function handleIncoming(msg: Incoming, send: Send, cfg: Config): Promise<void> {
  const t0 = performance.now();
  const key = chatKey(msg.channel, msg.chatId);
  const text = (msg.text ?? "").trim();
  // Over the flood cap: drop quietly. Replying would itself be the output the cap exists to stop.
  if (!floodLimiter().take(key).ok) return;
  try {
    if (msg.tooLarge) {
      return await send(`That file is too large. I can take recordings up to ${Math.floor(cfg.maxRecordingSeconds / 60)} minutes and pictures up to ${Math.floor(cfg.maxUploadBytes / 1048576)} MB.`);
    }
    if (!msg.file && (text === "" || /^\/?(start|help|hi|hello)\b/i.test(text))) return await send(HELP);
    const limit = getLimiter().take(key);
    if (!limit.ok) return await send(`You have sent a lot in a short time. Please wait about ${limit.retryAfterSeconds} seconds.`);

    let input: Input;
    if (msg.file) {
      await send(msg.file.kind === "audio" ? "Listening to your voice note…" : "Reading your picture…");
      const out = await wordsFromFile(msg.file, cfg, key);
      if (typeof out === "string") return await send(out);
      input = { kind: "text", text: out.text, media: out.media, textFrom: out.media.extracted!.kind, textEdited: false };
    } else if (URL_ONLY.test(text)) {
      parsePublicUrl(text);
      input = parseCreateRequest({ kind: "url", url: text }, cfg.maxInputChars);
    } else {
      input = parseCreateRequest({ kind: "text", text }, cfg.maxInputChars);
    }

    await send("Checking. This usually takes 5 to 15 seconds.");
    const deps = getDeps();
    const { id, cached } = await createInvestigation(input, deps);
    if (!cached) await runInvestigation(id, deps);
    const inv = await deps.store.get(id);
    await send(inv ? formatResult(inv, cfg.publicBaseUrl) : "Something went wrong while checking this. Please try again.");
    logEvent("info", { event: "chat_done", step: msg.channel, ms: performance.now() - t0, cached });
  } catch (e) {
    logEvent("warn", { event: "chat_failed", step: msg.channel, ms: performance.now() - t0, code: safeErrorCode(e) });
    const reply =
      e instanceof ValidationError || e instanceof UnsafeUrlError || e instanceof UploadError || e instanceof NotConfigured
        ? e.message
        : "Something went wrong while checking this. Please try again.";
    await send(reply).catch(() => {});
  }
}

/**
 * Remembers recent message ids so a webhook retry is not checked (and charged) twice.
 * Ids are hashed first: Telegram ids contain the chat id and WhatsApp ids encode the phone number.
 */
export class SeenIds {
  private seen = new Map<string, number>();
  constructor(private ttlMs = MAX_MESSAGE_AGE_SECONDS * 1000, private max = 5000) {}
  firstTime(rawId: string, now = Date.now()): boolean {
    const id = createHash("sha256").update(`fakt-seen\0${rawId}`).digest("hex").slice(0, 32);
    for (const [k, t] of this.seen) {
      if (now - t < this.ttlMs && this.seen.size <= this.max) break;
      this.seen.delete(k);
    }
    if (this.seen.has(id)) return false;
    this.seen.set(id, now);
    return true;
  }
}

/** Reads a provider download with a hard size cap. */
export async function downloadCapped(res: Response, maxBytes: number): Promise<Uint8Array> {
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new Error("download_failed");
  }
  const { readBodyWithLimit } = await import("../security/body.ts");
  return readBodyWithLimit(res, maxBytes);
}
