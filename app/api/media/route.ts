import { NextResponse } from "next/server";
import { getConfig } from "../../../lib/config.ts";
import { getImageReader, getMediaLimiter, getTextCaps, getTextLimiter, getTranscriber } from "../../../lib/deps.ts";
import { ProviderError } from "../../../lib/providers/llm.ts";
import { prepareExtractedText, textSha256 } from "../../../lib/media/text.ts";
import { logEvent, safeErrorCode } from "../../../lib/log.ts";
import { clientKey } from "../../../lib/security/ratelimit.ts";
import { sameOrigin } from "../../../lib/security/origin.ts";
import { detectType, inspectImage, signMediaReceipt, UploadError } from "../../../lib/security/upload.ts";
import { detectRecording, inspectRecording } from "../../../lib/security/recording.ts";
import { scanProvenance } from "../../../lib/security/provenance.ts";
import { BodyTooLargeError, readBodyWithLimit } from "../../../lib/security/body.ts";
import { NO_STORE } from "../../../lib/public.ts";
import type { ExtractedKind, Media } from "../../../lib/types.ts";

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: NO_STORE });
}

const mb = (n: number) => Math.floor(n / 1024 / 1024);

const MIME = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

/** Which "get the words" features work right now, so the page only offers what it can do. */
export async function GET() {
  const cfg = getConfig();
  return NextResponse.json(
    { transcribe: getTranscriber(cfg) !== null, imageText: getImageReader(cfg) !== null, demo: cfg.mode === "fake" },
    { headers: NO_STORE },
  );
}

class TextError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/**
 * Gets the words from a file, only when the person asked (`?text=1`). Recordings go to speech-to-text;
 * images go to an image model, and only the copy with hidden data removed is sent. Nothing is kept.
 */
async function readWords(
  request: Request,
  kind: ExtractedKind,
  run: () => Promise<string>,
  maxChars: number,
): Promise<{ text: string; truncated: boolean }> {
  if (!getTextLimiter().take(clientKey(request.headers)).ok) throw new TextError("Please wait a moment and try again.", 429);
  const t0 = performance.now();
  try {
    const out = prepareExtractedText(await run(), maxChars);
    logEvent("info", { event: "media_text", step: kind, ms: performance.now() - t0, count: out.text.length });
    return out;
  } catch (e) {
    if (e instanceof TextError) throw e;
    logEvent("warn", { event: "media_text_failed", step: kind, ms: performance.now() - t0, code: safeErrorCode(e) });
    if (e instanceof ProviderError && /_http_429$/.test(e.message)) {
      throw new TextError("FAKT is very busy right now. Please try again in a minute.", 503);
    }
    throw new TextError("We could not get the words from that file. You can type the message instead.", 502);
  }
}

const UNAVAILABLE = "Reading text from files is not available right now. You can type the message instead.";

/**
 * Checks an attached screenshot or short recording. The file is read in memory, identified by
 * content, and discarded. Its tags are read for AI markers first. Images then have hidden data
 * removed before their second fingerprint; recordings only have their length read (never decoded).
 * Only fingerprints, findings, the length and a signed receipt are returned. Nothing is saved.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request.headers)) return fail("That request came from somewhere we do not accept.", 403);
  if (!getMediaLimiter().take(clientKey(request.headers)).ok) return fail("Please wait a moment and try again.", 429);

  const cfg = getConfig();
  const wantText = new URL(request.url).searchParams.get("text") === "1";
  const caps = getTextCaps(cfg);
  const max = Math.max(cfg.maxUploadBytes, cfg.maxRecordingBytes);
  let buf: Uint8Array;
  try {
    buf = await readBodyWithLimit(request, max);
  } catch (e) {
    if (e instanceof BodyTooLargeError) return fail(`That file is too large. The limit is ${mb(max)} MB.`, 413);
    return fail("We could not read that file.", 400);
  }
  try {
    if (detectType(buf)) {
      const r = inspectImage(buf, cfg.maxUploadBytes);
      // Read the tags before hidden data is removed: the cleaned copy no longer carries them.
      const provenance = scanProvenance(buf, r.type);
      const media: Media = { type: r.type, sha256: r.sha256, cleanedSha256: r.cleanedSha256, removed: r.removed, provenance };
      let words: { kind: ExtractedKind; text: string; truncated: boolean; demo: boolean } | undefined;
      if (wantText) {
        const reader = getImageReader(cfg);
        if (!reader) throw new TextError(UNAVAILABLE, 503);
        if (!caps.ocr.allowed()) throw new TextError("FAKT is very busy right now. Please try again later.", 503);
        const read = await readWords(request, "image_text", async () => {
          caps.ocr.add(1);
          return (await reader.readText(r.cleaned, MIME[r.type])).text;
        }, cfg.maxInputChars);
        words = { kind: "image_text", ...read, demo: cfg.mode === "fake" };
        if (read.text) media.extracted = { kind: "image_text", sha256: textSha256(read.text), chars: read.text.length };
      }
      return NextResponse.json(
        { kind: "image", ...media, bytes: r.bytes, receipt: signMediaReceipt(media), ...(words ? { words } : {}) },
        { headers: NO_STORE },
      );
    }
    if (detectRecording(buf) || buf.length === 0) {
      const r = inspectRecording(buf, cfg.maxRecordingBytes, cfg.maxRecordingSeconds);
      const provenance = scanProvenance(buf, r.type);
      const media: Media = {
        type: r.type,
        sha256: r.sha256,
        cleanedSha256: r.cleanedSha256,
        removed: [],
        provenance,
        durationSeconds: r.durationSeconds,
      };
      let words: { kind: ExtractedKind; text: string; truncated: boolean; demo: boolean } | undefined;
      if (wantText) {
        const stt = getTranscriber(cfg);
        if (!stt) throw new TextError(UNAVAILABLE, 503);
        if (!caps.stt.allowed()) throw new TextError("FAKT is very busy right now. Please try again later.", 503);
        const read = await readWords(request, "transcript", async () => {
          caps.stt.add(r.durationSeconds);
          const out = await stt.transcribe(buf, r.type);
          // The length was read from the container header, which the sender controls. If the provider
          // heard more, charge the real length to the daily cap and refuse the result.
          if (out.seconds !== undefined && out.seconds > r.durationSeconds + 2) {
            caps.stt.add(Math.ceil(out.seconds - r.durationSeconds));
            throw new TextError("This recording is longer than its file says, so we cannot use it. Try saving it again.", 400);
          }
          return out.text;
        }, cfg.maxInputChars);
        words = { kind: "transcript", ...read, demo: cfg.mode === "fake" };
        if (read.text) media.extracted = { kind: "transcript", sha256: textSha256(read.text), chars: read.text.length };
      }
      return NextResponse.json(
        { kind: "recording", ...media, bytes: r.bytes, receipt: signMediaReceipt(media), ...(words ? { words } : {}) },
        { headers: NO_STORE },
      );
    }
    return fail("Only JPEG, PNG or WebP images, or MP4, MOV, M4A, WebM, OGG or WAV recordings, can be added.", 400);
  } catch (e) {
    if (e instanceof TextError) return fail(e.message, e.status);
    return fail(e instanceof UploadError ? e.message : "We could not read that file.", 400);
  }
}
