import { NextResponse } from "next/server";
import { getConfig } from "../../../lib/config.ts";
import { getDetector, getDetectorCap, getMediaLimiter } from "../../../lib/deps.ts";
import { clientKey } from "../../../lib/security/ratelimit.ts";
import { sameOrigin } from "../../../lib/security/origin.ts";
import { BodyTooLargeError, readBodyWithLimit } from "../../../lib/security/body.ts";
import { detectFile, EXTERNAL_MIME, FILE_KIND } from "../../../lib/security/filetype.ts";
import { scanProvenance, withExternal } from "../../../lib/security/provenance.ts";
import { sha256Hex } from "../../../lib/security/upload.ts";
import { externalFindings } from "../../../lib/providers/verifyai.ts";
import { NO_STORE } from "../../../lib/public.ts";
import { logEvent, safeErrorCode } from "../../../lib/log.ts";

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: NO_STORE });
}

/** Tells the page whether the optional external detector is set up, and the size limit. */
export async function GET() {
  const cfg = getConfig();
  return NextResponse.json({ external: getDetector(cfg) !== null, maxBytes: cfg.maxUploadBytes }, { headers: NO_STORE });
}

/**
 * Scans an uploaded image, audio, video, PDF or Office file for AI tags and Content Credentials.
 * The file is read in memory and discarded. Only the result and a fingerprint are returned.
 * `?external=1` also sends an image to Google's detector, and only when it is configured.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request.headers)) return fail("That request came from somewhere we do not accept.", 403);
  if (!getMediaLimiter().take(clientKey(request.headers)).ok) return fail("Please wait a moment and try again.", 429);

  const cfg = getConfig();
  let buf: Uint8Array;
  try {
    buf = await readBodyWithLimit(request, cfg.maxUploadBytes);
  } catch (e) {
    if (e instanceof BodyTooLargeError) {
      return fail(`That file is too large. The limit is ${Math.floor(cfg.maxUploadBytes / 1024 / 1024)} MB.`, 413);
    }
    return fail("We could not read that file.", 400);
  }
  if (buf.length === 0) return fail("That file is empty.", 400);

  const type = detectFile(buf);
  if (!type) {
    return fail("We can check images (JPEG, PNG, WebP), audio (MP3, WAV, M4A, OGG, FLAC), video (MP4, WebM), PDF and Office (DOCX, XLSX, PPTX) files.", 400);
  }
  const kind = FILE_KIND[type];

  let provenance = scanProvenance(buf, type);
  if (new URL(request.url).searchParams.get("external") === "1") {
    const detector = getDetector(cfg);
    const mime = EXTERNAL_MIME[type];
    const cap = getDetectorCap();
    if (!detector || !cap.allowed()) {
      provenance = withExternal(provenance, "unavailable");
    } else if (!mime) {
      provenance = withExternal(provenance, "unsupported");
    } else {
      cap.add(1); // charged before the call so two requests cannot both take the last slot
      try {
        const result = await detector.detect(buf, mime);
        provenance = withExternal(provenance, "done", externalFindings(result), result.model);
      } catch (e) {
        logEvent("warn", { event: "provenance_external_failed", code: safeErrorCode(e) });
        provenance = withExternal(provenance, "failed");
      }
    }
  }

  return NextResponse.json({ type, kind, bytes: buf.length, sha256: sha256Hex(buf), provenance }, { headers: NO_STORE });
}
