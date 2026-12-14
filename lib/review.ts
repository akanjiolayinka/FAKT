import { createHash, timingSafeEqual } from "node:crypto";
import { LABELS, type Investigation, type Label, type Review } from "./types.ts";
import { normaliseText, ValidationError } from "./validate.ts";

/** Labels a reviewer may give. "Under Review" is a state, not an answer. */
export const REVIEW_LABELS: readonly Label[] = ["supported", "contradicted", "misleading", "inconclusive"];
export const MAX_NOTE = 500;

/**
 * FAKT's own rule for asking a person: the weighing rules had to change the model's label, or a definite
 * answer rests on limited evidence. These are the reports most likely to be wrong.
 */
export function needsAutoReview(inv: Investigation): boolean {
  const r = inv.report;
  if (!r || inv.status !== "done" || r.demo) return false;
  if (r.perClaim.some((p) => p.weighing?.adjusted)) return true;
  return r.label !== "inconclusive" && r.strength === "limited";
}

export function requested(now = new Date(), auto = false): Review {
  return { status: "requested", requestedAt: now.toISOString(), ...(auto ? { auto: true } : {}) };
}

/** Records a reviewer's decision. A changed label replaces the report's label; the old one is kept. */
export function applyReview(inv: Investigation, label: Label, note: string, now = new Date()): Investigation {
  if (!inv.report) throw new ValidationError("This report has no result to review yet.");
  const prev = inv.report.label;
  const review: Review = {
    status: "reviewed",
    requestedAt: inv.review?.requestedAt ?? now.toISOString(),
    ...(inv.review?.auto ? { auto: true } : {}),
    reviewedAt: now.toISOString(),
    ...(label !== prev ? { previousLabel: inv.review?.previousLabel ?? prev } : inv.review?.previousLabel ? { previousLabel: inv.review.previousLabel } : {}),
    note,
  };
  return { ...inv, report: { ...inv.report, label }, review };
}

/** Validates `{ label, note }`. Unknown fields, unknown labels and empty or long notes are refused. */
export function parseDecision(body: unknown): { label: Label; note: string } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new ValidationError("Send a label and a note.");
  const b = body as Record<string, unknown>;
  if (Object.keys(b).some((k) => k !== "label" && k !== "note")) throw new ValidationError("That request has fields we do not accept.");
  if (typeof b.label !== "string" || !REVIEW_LABELS.includes(b.label as Label)) {
    throw new ValidationError(`Choose one of: ${REVIEW_LABELS.map((l) => LABELS[l]).join(", ")}.`);
  }
  if (typeof b.note !== "string") throw new ValidationError("Add a short note saying what you checked.");
  const note = normaliseText(b.note);
  if (note.length < 10) throw new ValidationError("Add a short note saying what you checked.");
  if (note.length > MAX_NOTE) throw new ValidationError(`Keep the note under ${MAX_NOTE} characters.`);
  return { label: b.label as Label, note };
}

/** Constant-time check of `Authorization: Bearer <token>`. False when review is not set up. */
export function reviewerAuthorized(header: string | null, token: string): boolean {
  if (!token || !header) return false;
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!m) return false;
  const a = createHash("sha256").update(m[1]).digest();
  const b = createHash("sha256").update(token).digest();
  return timingSafeEqual(a, b);
}
