import type { Input, Media } from "./types.ts";

export class ValidationError extends Error {}

const ALLOWED_KEYS = new Set(["kind", "text", "url", "media"]);
const HEX64 = /^[0-9a-f]{64}$/;

function parseMedia(v: unknown): Media | undefined {
  if (v === undefined || v === null) return undefined;
  const m = v as Record<string, unknown>;
  const ok =
    typeof m === "object" &&
    !Array.isArray(m) &&
    Object.keys(m).every((k) => ["type", "sha256", "cleanedSha256", "removed"].includes(k)) &&
    (m.type === "jpeg" || m.type === "png" || m.type === "webp") &&
    typeof m.sha256 === "string" && HEX64.test(m.sha256) &&
    typeof m.cleanedSha256 === "string" && HEX64.test(m.cleanedSha256) &&
    Array.isArray(m.removed) && m.removed.length <= 6 && m.removed.every((r) => typeof r === "string" && r.length <= 80);
  if (!ok) throw new ValidationError("The attached image details do not look right. Try attaching it again.");
  return { type: m.type as Media["type"], sha256: m.sha256 as string, cleanedSha256: m.cleanedSha256 as string, removed: m.removed as string[] };
}

export function normaliseText(s: string): string {
  return s.normalize("NFKC").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
}

/** Validates a create-investigation body. Rejects unknown fields and over-long strings. */
export function parseCreateRequest(body: unknown, maxChars: number): Input {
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
    return { kind: "text", text, truncated, media: parseMedia(obj.media) };
  }
  if (kind === "url") {
    if (typeof obj.url !== "string") throw new ValidationError("Add the link you want to check.");
    const url = obj.url.trim();
    if (url.length === 0 || url.length > 2048) throw new ValidationError("That link does not look right.");
    if (obj.media !== undefined) throw new ValidationError("Attach an image only when you paste a message.");
    return { kind: "url", url };
  }
  throw new ValidationError("Choose whether you are checking text or a link.");
}
