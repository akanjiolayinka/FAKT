import { createHash } from "node:crypto";
import { normaliseText } from "../validate.ts";
import type { ExtractedKind } from "../types.ts";

/** The exact text the report compares against: normalised and cut to the input limit, like a pasted message. */
export function prepareExtractedText(raw: string, maxChars: number): { text: string; truncated: boolean } {
  const clean = normaliseText(raw);
  return clean.length > maxChars ? { text: clean.slice(0, maxChars), truncated: true } : { text: clean, truncated: false };
}

export function textSha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Whether the message sent for checking is the extracted text as given, or the person changed it. */
export function textEdited(submitted: string, extracted: { sha256: string }): boolean {
  return textSha256(submitted) !== extracted.sha256;
}

export const EXTRACTED_KINDS: readonly ExtractedKind[] = ["transcript", "image_text"];
