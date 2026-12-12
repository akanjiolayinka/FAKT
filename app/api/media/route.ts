import { NextResponse } from "next/server";
import { getConfig } from "../../../lib/config.ts";
import { getMediaLimiter } from "../../../lib/deps.ts";
import { clientKey } from "../../../lib/security/ratelimit.ts";
import { sameOrigin } from "../../../lib/security/origin.ts";
import { detectType, inspectImage, signMediaReceipt, UploadError } from "../../../lib/security/upload.ts";
import { detectRecording, inspectRecording } from "../../../lib/security/recording.ts";
import { scanProvenance } from "../../../lib/security/provenance.ts";
import { BodyTooLargeError, readBodyWithLimit } from "../../../lib/security/body.ts";
import { NO_STORE } from "../../../lib/public.ts";
import type { Media } from "../../../lib/types.ts";

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: NO_STORE });
}

const mb = (n: number) => Math.floor(n / 1024 / 1024);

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
      return NextResponse.json({ kind: "image", ...media, bytes: r.bytes, receipt: signMediaReceipt(media) }, { headers: NO_STORE });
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
      return NextResponse.json({ kind: "recording", ...media, bytes: r.bytes, receipt: signMediaReceipt(media) }, { headers: NO_STORE });
    }
    return fail("Only JPEG, PNG or WebP images, or MP4, MOV, M4A, WebM, OGG or WAV recordings, can be added.", 400);
  } catch (e) {
    return fail(e instanceof UploadError ? e.message : "We could not read that file.", 400);
  }
}
