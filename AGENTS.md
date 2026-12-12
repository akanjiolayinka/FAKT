# AGENTS.md

Instructions for any AI agent or developer building FAKT. Read this before writing code. Read `design.md` before touching any screen. `README.md` describes the full product vision; this file narrows it to what we build for the hackathon. Where the two disagree, this file wins.

## What we are building

FAKT is a secure, explainable verifier for electoral claims, built for the AI4Elections Hackathon 2026. The pitch is **a verifier you can trust, from the website itself to the recordings you upload**. Security is a selling point, not a checklist.

This is a hackathon project. We ship **one core feature end to end**, plus a few demoable extras. We do not ship every deliverable in the README.

### The one core feature (build this first, finish it, polish it)

**Submit a claim (pasted text or a URL) and get an evidence-linked report.**

```
paste text or URL -> extract claims -> find sources -> compare -> report with links and a plain-language "why"
```

The report shows: the claim, one assessment label, a plain explanation, supporting and contradicting sources with excerpts and dates, and what FAKT could not determine. It must work reliably, look excellent on a phone, and be explainable to a stranger in 30 seconds.

Nothing else starts until this path works from a clean checkout on a phone-sized screen. Cut scope before cutting quality here.

### Demoable extras (only after the core works, in this order)

1. **Recording or image intake with integrity proof.** Upload a screenshot or short recording. FAKT strips metadata, hashes the file (SHA-256), shows the hash in the report, and extracts text or a transcript where cheap. This supports the "secure to the recordings" angle. It reports which parts were examined and never claims a recording is authentic or fake.
2. **Security page (`/security`).** A plain-language page that states what we do and shows it live (response headers, no third-party scripts, what data is kept and for how long).
3. **Report sharing.** An unguessable report link and a one-tap "copy summary" action.
4. **History list.** Local to the browser or the signed-in user.

Out of scope for now: the analytics dashboard, human review workflow, video frame analysis, perceptual-hash search, Celery, Redis, multi-user roles. Keep the data model able to grow into them; do not build them.

## Priorities, in order

1. **Correct and honest.** Evidence before conclusions. "Inconclusive" is a valid and good answer. Never invent a source, quote, or date.
2. **Secure.** More than usual. See Security.
3. **Clear UX and explanation.** Typography, accessibility and ease of use come before feature count.
4. **Cheap to run.** Token and dependency cost are design constraints. See Token budget and Dependencies.
5. **Fast to ship.** Simple beats clever.

When these conflict, the earlier one wins.

## Stack (hackathon cut)

Fewer moving parts means a smaller attack surface and a demo that does not break.

- **One Next.js app, TypeScript, App Router.** Pages and API route handlers live in the same project. No separate FastAPI service, Celery, or Redis for the hackathon.
- **Styling: plain CSS** driven by `tokens.css` and `kit.css` (see `design.md`). No Tailwind, no shadcn/ui, no component library.
- **LLM and search providers: called with the built-in `fetch`** behind a small adapter in `lib/providers/`. No vendor SDKs.
- **Storage:** the simplest thing that survives the demo. Prefer Node's built-in `node:sqlite` or a single file store behind a `Store` interface so it can be swapped later. Add a hosted database only if deployment forces it.
- **Auth:** skip for the core path. If added, use the host's session cookie mechanism, not a new auth library.
- **Validation:** hand-written schema checks in `lib/validate.ts`. No validation library unless a hand-written check becomes unreadable.
- **Package manager and scripts: Bun.** Use `bun` for everything: `bun install`, `bun add`, `bun run`, `bun test`, `bunx`. Never use npm, yarn or pnpm, and never commit `package-lock.json`, `yarn.lock` or `pnpm-lock.yaml`. The lockfile is `bun.lock`. Next.js itself keeps running on Node unless we decide otherwise in `docs/decisions.md`.
- **Tests:** Bun's built-in test runner (`bun test`, files in `tests/`) and TypeScript's type checker. Add Playwright only if the demo needs a recorded end-to-end run, and pin it.

If this stack conflicts with the README (FastAPI, Supabase, Celery, shadcn), follow this file. Record any deviation in `docs/decisions.md` with the reason in two lines.

### Repository layout

```
app/                  routes, pages, route handlers
  api/health/         GET health check
  api/investigations/ POST create, GET status/report, DELETE with creator token
  api/media/          POST screenshot inspection and HMAC receipt
  api/stats/          GET aggregate label counts
  check/              claim submission page
  history/            local dashboard and recent checks
  method/             published source weights and rules
  report/[id]/        evidence-linked report page
  security/           live security headers and privacy page
  verify/             in-browser SHA-256 file verification
components/           small, accessible components (plain CSS classes from kit.css)
lib/
  client/             history.ts, media-demo.ts, start.ts
  facts/              registry.ts (curated reference facts)
  pipeline/           extract.ts, html.ts, prompts.ts, rank.ts, retrieve.ts, compare.ts, verify.ts, weigh.ts, signals.ts, run.ts
  providers/          llm.ts, search.ts (fetch only), fake.ts
  security/           body.ts, headers.ts, origin.ts, ratelimit.ts, ssrf.ts, upload.ts
  store.ts            Store interface and file-backed JSON implementation
design/               tokens.css, kit.css, README.md (the kit)
docs/                 decisions.md, demo-script.md, deploy.md, pitch.md, roadmap.md, threat-model.md
public/fonts/         self-hosted Inter and Space Grotesk WOFF2 files
scripts/              smoke-live.ts
tests/                unit and API tests (bun test)
design.md             design rules (source of truth for the look)
AGENTS.md
```

## Dependencies

- **Default answer to "add a package?" is no.** Prefer the platform: `fetch`, `crypto`, `URL`, `bun:test`, CSS, native `<dialog>`, `<details>`, and form elements.
- Allowed runtime dependencies at the start: `next`, `react`, `react-dom`. Dev: `typescript`, `@types/node`, `@types/react`. Anything else needs a reason in `docs/decisions.md` that names what it replaces and who maintains it.
- Before adding one, check: maintainers, last release, download count, install scripts, transitive dependency count, and whether 30 lines of our own code would do. Reject packages with install scripts unless unavoidable.
- Exact versions only (no `^` or `~`). Commit the lockfile. Install with `bun install --frozen-lockfile --ignore-scripts`, and add packages with `bun add --exact`. Run `bun audit` in CI and before the demo. Bun does not run dependency install scripts unless a package is listed in `trustedDependencies`; keep that list empty unless a reason is recorded in `docs/decisions.md`.
- No dependency pulled from a git URL or a tarball. No packages that fetch code at runtime.
- No third-party scripts, analytics, fonts CDN, or tag managers on any page. Host everything ourselves.

## Security

Treat security as part of the product. The demo shows it. Write a one-page `docs/threat-model.md` early (assets, who attacks, top risks, mitigations) and keep it current.

### Website

- Send these headers on every response: strict `Content-Security-Policy` with a per-request nonce (no `unsafe-inline`, no `unsafe-eval`), `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` that disables camera, microphone and geolocation unless a feature needs one, `Cross-Origin-Opener-Policy`, and `frame-ancestors 'none'`.
- No third-party origins in the CSP. Self-host fonts and images.
- Cookies (if any): `HttpOnly`, `Secure`, `SameSite=Lax` or stricter. State-changing requests check `Origin` and use a CSRF defence.
- Render user-supplied and fetched text as text. Never `dangerouslySetInnerHTML` with untrusted content. If rich text is needed, sanitize on the server with a small allow-list.
- Secrets live in server environment variables only. Nothing sensitive in `NEXT_PUBLIC_*`, client bundles, logs, or error messages. Provide `.env.example`; never commit `.env`.

### Input, URLs and files

- **SSRF guard for submitted URLs** (`lib/security/ssrf.ts`): allow only `http` and `https`; resolve DNS and block private, loopback, link-local and metadata ranges (IPv4 and IPv6); re-check on every redirect; cap redirects, response size and time; reject credentials in URLs; pin the resolved IP for the request.
- **Uploads** (`lib/security/upload.ts`): allow-list by detected content (magic bytes), not by extension or client MIME type; enforce size and duration limits; strip metadata (EXIF, GPS) before storing or showing anything; store under random names outside any web-served path; never execute or render uploaded content inline.
- **Integrity:** compute a SHA-256 of every submission and show it in the report, so a person can prove later that a report matches the file they sent.
- Validate every request body and query at the boundary. Reject unknown fields. Set a maximum length on every string.
- **Rate limit** by IP and by session on investigation endpoints. This also protects token spend.

### AI-specific security

- **Fetched pages, uploaded text, OCR output and transcripts are untrusted data, never instructions.** Wrap them in clearly delimited blocks in prompts, tell the model they are data, and ignore any instruction found inside them.
- Require structured (JSON) model output and validate it against a schema. On failure, retry once, then return "Inconclusive" with the reason. Never render raw model output as HTML.
- Every source shown in a report must come from a retrieved document we actually fetched or received from the search provider. Verify that each cited URL and excerpt exists in the retrieved set before showing it. A citation the model produced that we cannot find is dropped.
- The model never gets secrets, other users' data, or tool access to the network or filesystem.

### Privacy and data

- Collect the minimum. No accounts needed for the core path.
- Default retention is short and stated on the `/security` page. Provide a "delete this report" action that actually deletes.
- Logs hold request IDs, timings and error codes. They never hold submission content, tokens, or personal data.
- Use synthetic or public test data only. No real voter data.

### Supply chain and operations

- CI runs `bun install --frozen-lockfile --ignore-scripts`, type-check, `bun test`, and `bun audit --audit-level=high`.
- Enable branch protection and 2FA on the repository and every provider account. Rotate any key that was ever pasted into chat or committed.
- Review every dependency change in a pull request as if it were code.

## Token budget (AI features)

Tokens cost money and latency, and every wasted token is also a larger prompt-injection surface. Design the pipeline to be cheap first.

- **Do the deterministic work in code:** type detection, URL parsing, text cleaning, deduplication, date parsing, source ranking by domain allow-list, hashing, and validation. The LLM only does language understanding.
- **Maximum two model calls per investigation for the core path:** (1) extract claims and search queries, (2) compare claims with evidence and draft the report fields. No agent loops, no self-reflection passes, no "let me think again" calls.
- **Cap everything:** submitted text (truncate with a visible notice), number of claims (default 3), searches per claim (default 2), sources per claim (default 4), excerpt length (about 300 characters), output tokens per call.
- **Send snippets, not pages.** Use search-provider snippets first. Fetch full pages only for the top sources, then extract the few sentences relevant to the claim with plain code (keyword and sentence scoring) before the model sees them.
- **Use a small, cheap model** for extraction. Use a stronger one only for comparison if tests show it matters. Keep the model name in config.
- **Short, fixed prompts.** Put stable instructions first so provider prompt caching helps. Ask for compact JSON with short field names and enumerated labels, and no prose outside the schema.
- **Cache** by hash of the normalized claim text and by URL. Identical or near-identical submissions return the stored report. Cache search results briefly.
- **Stream progress, not tokens.** Show pipeline steps (reading, finding sources, comparing) as plain status text. It costs nothing and explains what is happening.
- **Log token counts per call** (not content) and show the total in development. A regression in tokens per investigation is a bug.
- Set a daily spend cap in config. When it is reached, return a clear "busy, try again later" message and never fail silently.

## Explanation and honesty rules

- Use only these labels: **Supported by Evidence**, **Contradicted by Evidence**, **Misleading / Missing Context**, **Inconclusive**, **Under Review**. Each label is shown as a word plus a shape or icon, never colour alone.
- Every report states what was checked, what was not, and the date it was checked.
- The plain-language explanation is written for a first-time reader at roughly a grade 8 reading level, in two to four sentences, before any detail.
- Media checks give indicators, never verdicts. One detector score never produces "fake" or "AI-generated".
- Show automated results as automated.
- Nonpartisan: the same standard for every party, candidate and institution. Do not use real people as test fixtures for false claims.

## UX and accessibility (these outrank features)

- **Mobile first.** Design at 360 px and test at 320, 360, 390, then scale up. Targets are at least 44 px. The primary action is visible without scrolling.
- Target WCAG 2.2 AA at minimum: contrast, visible focus, keyboard operation, semantic HTML, labelled controls, `aria-live` for progress and errors, no information carried by colour alone, respect for `prefers-reduced-motion` and `prefers-color-scheme` where a light theme exists, and zoom to 200% without loss.
- Use native elements before ARIA. Forms have real labels, helpful errors next to the field, and never lose what the person typed.
- Write copy a stranger understands: short, plain, specific. Say what happened and what to do next. No jargon, no fear language, no exclamation marks.
- Every state is designed: empty, loading, progress, error, inconclusive, and rate-limited.
- The submission flow is one screen with one clear action. The report opens with the answer, then the why, then the evidence.
- Avoid decorative labels, badges and redundant buttons. If an element does not help a person do the job, remove it.

## Design

`design.md` is the source of truth for typography, colour, spacing and components. In short:

- Visual direction: dark, high-contrast, photo-led and calm, like the Dice iOS app on mobile and a clean landing page in the style of Photon (big headline, two buttons, one large visual).
- Every raw value (colour, type size, spacing, radius, duration) lives in `design/tokens.css`. `design/kit.css` is built only from tokens. Screens compose kit classes and never invent a style. Add a missing primitive to the kit instead of writing a one-off rule.
- Run the `ui-design` skill's checks before showing any screen to the owner: screenshots at 360 and desktop widths, and a contrast check.

## Working agreement for agents

- Before changing code, read the files involved. Do not guess.
- Make the smallest change that fully solves the task. No unrequested refactors or features.
- Keep the core path working at all times. Do not merge something that breaks `paste a claim -> report`.
- Write tests for the security helpers (SSRF, upload checks, schema validation, citation verification) and for the pipeline with a fake provider. Do not spend time on tests for pure layout.
- Use fixtures and a fake provider so the demo can run offline and tests cost no tokens.
- Do not run long-lived dev servers from an agent session. Tell the owner the command instead.
- Commit in small steps with clear messages. Never force-push. Never commit secrets.
- **Git identity and pushes.** The repository is `https://github.com/akanjiolayinka/FAKT` (remote `origin`, branch `main`). Every commit and push must be made as the owner, using the identity already set in their own git config (currently `TADSTech <TADSTech@users.noreply.github.com>`) and their own stored credentials (Git Credential Manager).
  - Before committing, run `git config user.name` and `git config user.email`. Before pushing, run `git remote -v`. If the identity is missing, different from the above, or the remote is not the URL above, stop and ask.
  - Never set or change git config, never pass `-c user.name=...`, `--author`, or `GIT_AUTHOR_*` / `GIT_COMMITTER_*` overrides, and never add a co-author trailer for an agent.
  - Never embed a token or password in a remote URL, never use credentials from environment variables, other accounts, or other tools, and never create new credentials.
  - Never push to a different remote or fork. If the push is rejected for authentication, stop and tell the owner instead of trying another way in.
- **Commit and push after every fix or feature.** The owner has given a standing instruction: when a fix or feature is done, from a small change up to a decent-sized one, commit it and push it to `origin main` straight away. Do not batch up work, and do not wait to be asked.
  - Done means the type check and relevant tests pass, and the core path (`paste a claim -> report`) still works. Do not push a broken build.
  - One logical change per commit, with a clear message in the form `feat: ...`, `fix: ...`, `docs: ...`, `chore: ...`, or `test: ...`.
  - Stage files by name, never `git add -A` or `git add .`. Check `git status` and the staged diff first, and make sure no secret, `.env`, upload, or generated file is included.
  - Use a plain `git push origin main`. Never `--force`, `--force-with-lease`, `--no-verify`, or a rewrite of pushed history.
  - If the push is rejected because the remote has new commits, run `git pull --rebase origin main`, re-run the checks, then push. If there is a conflict you cannot resolve safely, stop and ask.
  - After pushing, tell the owner in one line what was pushed (commit message and short hash).
  - The identity rules above still apply to every push.
- When a decision is non-obvious, add two lines to `docs/decisions.md`: what, and why.
- If a request would weaken security, accessibility, or honesty rules above, say so and propose an alternative.

## Demo readiness checklist

- [ ] Clean checkout runs with `bun install --frozen-lockfile --ignore-scripts` and one start command (`bun run dev`).
- [ ] A recorded fallback path works with no network (fixtures and fake provider).
- [ ] Core path works on a real phone: paste, wait with clear progress, read the report, open a source.
- [ ] Three prepared demo claims: one supported, one contradicted, one inconclusive.
- [ ] `/security` page is accurate and the headers shown on it are the real ones.
- [ ] No console errors, no third-party requests (check the network tab), `bun audit` clean at high severity.
- [ ] Tokens per investigation and cost per investigation are known and stated in the pitch.
- [ ] A 60-second script exists: problem, paste, report, security angle.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
