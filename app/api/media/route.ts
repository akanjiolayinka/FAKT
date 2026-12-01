import { NextResponse } from "next/server";
import { getConfig } from "../../../lib/config.ts";
import { getLimiter } from "../../../lib/deps.ts";
import { clientKey } from "../../../lib/security/ratelimit.ts";
import { sameOrigin } from "../../../lib/security/origin.ts";
import { inspectImage, UploadError } from "../../../lib/security/upload.ts";
import { NO_STORE } from "../../../lib/public.ts";

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: NO_STORE });
}

/**
 * Checks an attached screenshot. The file is read in memory, identified by content, and discarded.
 * Only its fingerprints and the list of hidden data found are returned. Nothing is saved.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request.headers)) return fail("That request came from somewhere we do not accept.", 403);
  if (!getLimiter().take(clientKey(request.headers)).ok) return fail("Please wait a moment and try again.", 429);

  const max = getConfig().maxUploadBytes;
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > max) return fail("That image is too large.", 413);

  const buf = new Uint8Array(await request.arrayBuffer());
  try {
    const r = inspectImage(buf, max);
    return NextResponse.json(
      { type: r.type, bytes: r.bytes, sha256: r.sha256, cleanedSha256: r.cleanedSha256, removed: r.removed },
      { headers: NO_STORE },
    );
  } catch (e) {
    return fail(e instanceof UploadError ? e.message : "We could not read that image.", 400);
  }
}
