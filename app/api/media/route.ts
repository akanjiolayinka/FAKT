import { NextResponse } from "next/server";
import { getConfig } from "../../../lib/config.ts";
import { getMediaLimiter } from "../../../lib/deps.ts";
import { clientKey } from "../../../lib/security/ratelimit.ts";
import { sameOrigin } from "../../../lib/security/origin.ts";
import { inspectImage, signMediaReceipt, UploadError } from "../../../lib/security/upload.ts";
import { scanProvenance } from "../../../lib/security/provenance.ts";
import { BodyTooLargeError, readBodyWithLimit } from "../../../lib/security/body.ts";
import { NO_STORE } from "../../../lib/public.ts";

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: NO_STORE });
}

/**
 * Checks an attached screenshot. The file is read in memory, identified by content, and discarded.
 * Only its fingerprints, the list of hidden data found, and a signed receipt are returned. Nothing is saved.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request.headers)) return fail("That request came from somewhere we do not accept.", 403);
  if (!getMediaLimiter().take(clientKey(request.headers)).ok) return fail("Please wait a moment and try again.", 429);

  const max = getConfig().maxUploadBytes;
  let buf: Uint8Array;
  try {
    buf = await readBodyWithLimit(request, max);
  } catch (e) {
    if (e instanceof BodyTooLargeError) {
      return fail(`That image is too large. The limit is ${Math.floor(max / 1024 / 1024)} MB.`, 413);
    }
    return fail("We could not read that image.", 400);
  }
  try {
    const r = inspectImage(buf, max);
    // Read the tags before hidden data is removed: the cleaned copy no longer carries them.
    const provenance = scanProvenance(buf, r.type);
    const media = { type: r.type, sha256: r.sha256, cleanedSha256: r.cleanedSha256, removed: r.removed, provenance };
    return NextResponse.json({ ...media, bytes: r.bytes, receipt: signMediaReceipt(media) }, { headers: NO_STORE });
  } catch (e) {
    return fail(e instanceof UploadError ? e.message : "We could not read that image.", 400);
  }
}
