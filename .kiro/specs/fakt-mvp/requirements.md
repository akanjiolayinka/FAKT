# Requirements: FAKT hackathon MVP

Goal: one core feature end to end (claim in, evidence-linked report out), secure by default, mobile first, cheap to run. Rules live in `AGENTS.md` and `design.md`.

## R1 Submit a claim
User story: As a citizen, I paste a message or a link so FAKT can check it.
- R1.1 One screen with a labelled text area, an "Add a link" mode, and one primary button.
- R1.2 Input is limited to `MAX_INPUT_CHARS`; longer input is truncated with a visible notice.
- R1.3 A submitted URL must be public `http(s)`; private, loopback, link-local and metadata addresses are rejected with a plain message.
- R1.4 Typed text is never lost on error.

## R2 Investigation pipeline
- R2.1 At most two model calls per investigation (extract, compare).
- R2.2 Up to `MAX_CLAIMS` claims, `MAX_SOURCES_PER_CLAIM` sources each, excerpts of about 300 characters.
- R2.3 Every cited source and excerpt must exist in the retrieved set; others are dropped.
- R2.4 Invalid model output is retried once, then the result is Inconclusive with a reason.
- R2.5 Identical normalised input returns the cached report.
- R2.6 `PROVIDER_MODE=fake` runs the whole path offline with fixtures and no tokens.

## R3 Report
- R3.1 Opens with one label (word plus glyph), a one-sentence summary, then a 2 to 4 sentence explanation.
- R3.2 Evidence rows show source, date, excerpt, stance (supports or contradicts) and an external link.
- R3.3 States what could not be checked, the date checked, and "Automated result".
- R3.4 Shows the SHA-256 of the submission. Report can be deleted by the user.

## R4 Progress and states
- R4.1 Progress is shown as plain steps in an `aria-live` region.
- R4.2 Empty, loading, error, inconclusive and rate-limited states are designed.

## R5 Security
- R5.1 Strict CSP with nonce, HSTS, nosniff, no-referrer, Permissions-Policy, COOP, no framing, on every response.
- R5.2 No third-party origins; fonts and images are self-hosted.
- R5.3 Request bodies are validated, unknown fields rejected, strings length-capped.
- R5.4 Rate limiting on investigation endpoints; daily spend cap.
- R5.5 Fetched and uploaded content is treated as untrusted data in prompts.
- R5.6 Secrets stay on the server; logs hold no submission content.

## R6 Design and accessibility
- R6.1 All style values come from `design/tokens.css`; `kit.css` uses tokens only (tested).
- R6.2 WCAG 2.2 AA, 44 px targets, visible focus, works at 320 px and at 200% zoom.

## R7 Extras (after core)
- R7.1 `/security` page showing the real headers and retention.
- R7.2 Image or recording intake: type check by magic bytes, metadata stripped, SHA-256 shown, nothing claimed about authenticity.
- R7.3 Report sharing by unguessable link and copy-summary.
- R7.4 History of checks on this device.
