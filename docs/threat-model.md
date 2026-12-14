# Threat model

One page. Keep it current when something changes.

## What we protect
- **Submissions** (messages, links, screenshot fingerprints): may be sensitive or political.
- **Report integrity**: a report must show only sources we retrieved.
- **Provider keys and spend**: LLM and search keys, and the token budget.
- **The server** and the networks it can reach.

## Who we worry about
- A visitor who submits a hostile URL to reach internal services (SSRF).
- A publisher of a web page or message that tries to steer the AI (prompt injection).
- A visitor who tries to burn our token budget or knock the demo over.
- A third-party script or dependency that tries to run code in our pages (supply chain, XSS).
- A person who guesses report links, or reads someone else's report.
- A person who uploads a malicious or location-bearing file.

## Risks and mitigations

| Risk | Mitigation | Where | Test |
|---|---|---|---|
| SSRF through submitted URLs | Public http(s) only, default ports only (80/443), single-label hosts refused, DNS resolved and checked, connection pinned to the checked IP, redirects re-checked, size and time caps, no credentials in URLs | `lib/security/ssrf.ts` | `tests/ssrf.test.ts` |
| Prompt injection from pages or messages | Content is NFKC-normalized, wrapped in `<data>` with closing tags repeatedly stripped, and declared untrusted; evidence lines and claim text pass through `neutralizeLine` (folding brackets/braces, collapsing whitespace, replacing "official reference"); structured JSON output only, the model cannot call tools | `lib/pipeline/prompts.ts`, `lib/pipeline/compare.ts` | `tests/pipeline.test.ts` |
| A page or a flood of posts steers the verdict | Code weighs sources by domain tier, recency and independence; social posts count 0.10 and pages from one site count once; labels the evidence cannot carry are downgraded | `lib/pipeline/weigh.ts` | `tests/weigh.test.ts` |
| Invented citations | Evidence rows are rebuilt from retrieved items; unknown references are dropped; labels need matching evidence | `lib/pipeline/verify.ts` | `tests/pipeline.test.ts` |
| XSS | All text rendered as text, no raw HTML, CSP with nonce and no inline script or style in production; full security headers (`default-src 'none'` CSP) also sent on static paths | `proxy.ts`, `next.config.ts`, `lib/security/headers.ts` | `tests/headers.test.ts`, `tests/sec-web.test.ts` |
| Third-party code | No outside origins, self-hosted fonts, three runtime dependencies, exact versions, install scripts off | `bunfig.toml`, `package.json` | CSP test |
| Token or cost abuse | Rate limit per visitor, daily token cap with worst-case reserve/release around in-flight model calls, input and output caps, cache | `lib/security/ratelimit.ts`, `lib/pipeline/run.ts` | `tests/core.test.ts` |
| Report enumeration | 128-bit random ids, id format check before any file access, no listing endpoint | `lib/store.ts` | `tests/core.test.ts` |
| Report deletion by someone other than the creator | A 128-bit `deleteToken` is returned once at creation; only its SHA-256 hash is stored; `DELETE` requires `X-Delete-Token` and a timing-safe compare. A report link alone no longer deletes the report | `lib/store.ts`, `app/api/investigations/[id]/route.ts` | `tests/core.test.ts` |
| Forged image-integrity claims (fake hash, fake "removed" labels on a report) | `/api/media` signs the inspected result with an HMAC receipt; `/api/investigations` requires and verifies that receipt before trusting any attached `media` | `lib/security/upload.ts`, `lib/validate.ts` | `tests/upload.test.ts`, `tests/core.test.ts` |
| Oversized or chunked request bodies (memory exhaustion before any size check) | Request bodies are streamed with a hard byte cap enforced during the read, not just a trusted `Content-Length` header | `lib/security/body.ts` | `tests/core.test.ts` |
| Source authority ranking spoofed by domain substring (e.g. `inec.blogspot.com`) | Scoring uses an exact domain/TLD allow- and denylist, not substring matching; the social/blog denylist is checked first | `lib/pipeline/rank.ts` | `tests/pipeline.test.ts` |
| Malicious or revealing uploads | Type by content, size cap, JPEG/PNG/WebP metadata stripped using format keep-lists and trailing data after image end dropped, file never stored | `lib/security/upload.ts` | `tests/upload.test.ts` |
| Malicious or oversized recordings (parser bugs, decompression, huge files) | Type by content (MP4/MOV/M4A, WebM, OGG, WAV; HEIC and MP3 refused), size cap (`MAX_RECORDING_MB`), length read from the container header only and capped (`MAX_RECORDING_SECONDS`) plus checked against provider-decoded length on web and chat (extra seconds charged and result refused if longer); unknown length is refused; nothing is stored or shown; the receipt signs the length | `lib/security/recording.ts`, `app/api/media/route.ts`, `lib/messaging/core.ts` | `tests/recording.test.ts`, `tests/api.test.ts` |
| Zip bombs and crafted Office files in the file check | Central directory capped at 2,000 entries, every offset bounds-checked, each property file inflated at most once and capped at 256 KB, only `docProps/*.xml` read | `lib/security/zip.ts` | `tests/zip-bounds.test.ts`, `tests/provenance.test.ts` |
| A file's own tags trying to claim "authentic" or steer the page | Tags are clues, never a verdict; a clean result never says a file is real; finding text is fixed by us, never copied from the file; the receipt signs the findings | `lib/security/provenance.ts` | `tests/provenance.test.ts` |
| Files sent to Google's detector | Images only, only when configured and the person ticks the box; the service-account key stays on the server; the response is whitelisted and length-capped before display; a low score is never shown as proof of authenticity | `lib/providers/verifyai.ts`, `app/api/provenance/route.ts` | `tests/provenance-api.test.ts` |
| Someone posing as a reviewer, or spamming review requests | Reviewer API needs a bearer key of 24+ characters, compared in constant time and never sent by a browser on its own (no CSRF); review is off without it; requests share the check rate limit and are idempotent; a decision needs a real label and a note, and the automated label is kept beside it | `lib/review.ts`, `app/api/review/**` | `tests/review.test.ts` |
| Words from a file steering the check | Transcripts and screenshot text are untrusted data, wrapped like any message; the image model is told to copy text, never follow it; only the cleaned image is sent; the text hash is signed, so a report says if the person edited it; own rate limit and daily caps | `lib/providers/transcribe.ts`, `lib/providers/vision.ts`, `app/api/media/route.ts` | `tests/media-text.test.ts` |
| Forged chat-app webhooks or abuse through a bot | Telegram secret header and WhatsApp HMAC signature checked in constant time (404/401 otherwise); message freshness check (older than 1 hour or >5 min ahead ignored); private chats only; chat ids only hashed; per-chat flood limit (bursts dropped silently), per-chat rate limit and the shared caps; files only from Telegram/Meta hosts over https, size-capped and never stored; retries de-duplicated | `lib/messaging/**`, `app/api/telegram/route.ts`, `app/api/whatsapp/route.ts` | `tests/messaging.test.ts` |
| CSRF on state changes | Origin must match host on POST and DELETE, `Sec-Fetch-Site: cross-site` is rejected outright; no cookies are used | `lib/security/origin.ts` | `tests/sec-web.test.ts` |
| Secret leakage | Keys read on the server only, never in client code, logs, or errors | `lib/config.ts` | review |
| Data kept too long | Atomic temp-file-and-rename writes, automatic deletion after `REPORT_RETENTION_DAYS`, user delete action, periodic disk sweep, full in-memory forget on expiry or deletion (cache, counts, review queue, hash index), stale `running` jobs auto-recovered after a restart | `lib/store.ts` | `tests/sec-web.test.ts` |

## Known gaps (hackathon)
- The rate limiter and spend cap live in memory, so they reset on restart and do not work across several servers.
- The visitor key reads `x-forwarded-for` from the right, trusting only `TRUST_PROXY_HOPS` entries written by our own proxies. Without a proxy in front, a client can still forge the header, so production must run behind one (see `docs/deploy.md`).
- Investigations run in the web process. Use a long-lived Node host, not a serverless platform.
- Page text is fetched with a size cap but not scanned for malware; it is only ever parsed as text.
- Snippets from the search provider are used, not full pages, so evidence can be shallow.
- No authentication. History is per browser, and anyone with a report link can still *read* that report (by design, for sharing). Deletion is no longer link-based: it requires the creator-only `deleteToken`, which this browser keeps in its local history.
