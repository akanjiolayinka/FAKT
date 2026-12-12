import { RECORDING_TYPES, type Input, type Media, type RecordingType } from "./types.ts";
import { isAllowedRemovedLabel, verifyMediaReceipt } from "./security/upload.ts";
import { parseProvenance } from "./security/provenance.ts";

export class ValidationError extends Error {}

const ALLOWED_KEYS = new Set(["kind", "text", "url", "media", "mediaReceipt"]);
const HEX64 = /^[0-9a-f]{64}$/;

export type ParseOptions = { requireMediaReceipt?: boolean };

function parseMedia(v: unknown, receipt: unknown, requireReceipt: boolean): Media | undefined {
  if (v === undefined || v === null) {
    if (receipt !== undefined && receipt !== null) {
      throw new ValidationError("The attached image details do not look right. Try attaching it again.");
    }
    return undefined;
  }
  const m = v as Record<string, unknown>;
  const ok =
    typeof m === "object" &&
    !Array.isArray(m) &&
    Object.keys(m).every((k) => ["type", "sha256", "cleanedSha256", "removed", "provenance", "durationSeconds"].includes(k)) &&
    (m.type === "jpeg" || m.type === "png" || m.type === "webp" || RECORDING_TYPES.includes(m.type as RecordingType)) &&
    typeof m.sha256 === "string" && HEX64.test(m.sha256) &&
    typeof m.cleanedSha256 === "string" && HEX64.test(m.cleanedSha256) &&
    Array.isArray(m.removed) && m.removed.length <= 8 &&
    m.removed.every((r) => typeof r === "string" && isAllowedRemovedLabel(r));
  const isRecording = RECORDING_TYPES.includes(m.type as RecordingType);
  // Recordings must carry a sane length and no "removed" claims; images must not carry a length.
  const shapeOk = isRecording
    ? Number.isInteger(m.durationSeconds) && (m.durationSeconds as number) >= 1 && (m.durationSeconds as number) <= 3600 &&
      (m.removed as unknown[]).length === 0 && m.cleanedSha256 === m.sha256
    : m.durationSeconds === undefined;
  if (!ok || !shapeOk) throw new ValidationError("The attached file details do not look right. Try attaching it again.");
  const provenance = m.provenance === undefined ? undefined : parseProvenance(m.provenance);
  if (provenance === null) throw new ValidationError("The attached file details do not look right. Try attaching it again.");
  const media: Media = {
    type: m.type as Media["type"],
    sha256: m.sha256 as string,
    cleanedSha256: m.cleanedSha256 as string,
    removed: m.removed as string[],
    ...(provenance ? { provenance } : {}),
    ...(isRecording ? { durationSeconds: m.durationSeconds as number } : {}),
  };
  if (receipt !== undefined && receipt !== null) {
    if (typeof receipt !== "string" || !verifyMediaReceipt(media, receipt)) {
      throw new ValidationError("The attached image receipt has expired or is invalid. Try attaching it again.");
    }
  } else if (requireReceipt) {
    throw new ValidationError("The attached image could not be verified. Try attaching it again.");
  }
  return media;
}

export function normaliseText(s: string): string {
  return s.normalize("NFKC").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
}

/** Validates a create-investigation body. Rejects unknown fields and over-long strings. */
export function parseCreateRequest(body: unknown, maxChars: number, opts: ParseOptions = {}): Input {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new ValidationError("Send a message or a link to check.");
  }
  const obj = body as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!ALLOWED_KEYS.has(key)) throw new ValidationError("That request has fields we do not accept.");
  }
  const kind = obj.kind;
  if (kind === "text") {
    if (typeof obj.text !== "string") throw new ValidationError("Paste the message you want to check.");
    if (obj.text.length > maxChars * 4) throw new ValidationError("That message is too long to check.");
    let text = normaliseText(obj.text);
    if (text.length < 8) throw new ValidationError("Add a little more text so there is something to check.");
    const truncated = text.length > maxChars;
    if (truncated) text = text.slice(0, maxChars);
    return { kind: "text", text, truncated, media: parseMedia(obj.media, obj.mediaReceipt, Boolean(opts.requireMediaReceipt)) };
  }
  if (kind === "url") {
    if (typeof obj.url !== "string") throw new ValidationError("Add the link you want to check.");
    const url = obj.url.trim();
    if (url.length === 0 || url.length > 2048) throw new ValidationError("That link does not look right.");
    if (obj.media !== undefined || obj.mediaReceipt !== undefined) {
      throw new ValidationError("Attach an image only when you paste a message.");
    }
    return { kind: "url", url };
  }
  throw new ValidationError("Choose whether you are checking text or a link.");
}
