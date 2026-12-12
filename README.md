# FAKT

### A secure, explainable verifier for electoral claims

**Tagline:** Investigate. Verify. Know the Facts.

FAKT helps people check suspicious electoral information before they share it. Paste a message or a link, and FAKT extracts the claims, finds relevant sources, compares them with the evidence, and writes a plain-language report with links you can open and check yourself.

It is built for the **AI4Elections Hackathon 2026**. What sets it apart is that it is not just another verifier: it is a **secure** one, from the website itself to the recordings you upload.

> **Important:** FAKT is an investigative aid, not an authority. Its assessments depend on the quality, relevance and freshness of the evidence it can find. When evidence is insufficient or conflicting, FAKT says so.

------------------------------------------------------------------------

## Contents

-   [The problem](#the-problem)
-   [What FAKT does](#what-fakt-does)
-   [Hackathon scope](#hackathon-scope)
-   [How an investigation works](#how-an-investigation-works)
-   [Assessment labels](#assessment-labels)
-   [Security](#security)
-   [Cost and token discipline](#cost-and-token-discipline)
-   [Design principles](#design-principles)
-   [Technology](#technology)
-   [Repository structure](#repository-structure)
-   [Getting started](#getting-started)
-   [Configuration](#configuration)
-   [API](#api)
-   [Responsible AI and privacy](#responsible-ai-and-privacy)
-   [Roadmap](#roadmap)
-   [Contributing](#contributing)
-   [Disclaimer](#disclaimer)

Building with an AI agent or as a new contributor? Read [`AGENTS.md`](AGENTS.md) first and [`design.md`](design.md) before touching any screen.

------------------------------------------------------------------------

## The problem

During election periods, misleading information spreads quickly through social media, messaging apps and websites. Common examples:

-   False announcements about election dates, procedures or polling locations.
-   Old photos or videos shared as if they show current events.
-   Edited images and videos presented without context.
-   Impersonation of electoral institutions.
-   Unverified reports that circulate before anyone can check them.

People rarely have the time or tools to investigate. A bare AI answer is not enough either: users need to see **what was checked, which sources were used, and why** an assessment was reached. And a tool people trust with sensitive material has to be safe to use in the first place.

## What FAKT does

-   **Extracts checkable claims** from pasted text or a link.
-   **Finds sources**, preferring official electoral bodies, public records and credible reporting.
-   **Compares claims with evidence** and says whether it supports, contradicts, adds context, or is not enough.
-   **Explains the result** in two to four plain sentences, then shows the evidence with excerpts, dates and links.
-   **Admits uncertainty.** "Inconclusive" is a valid, respectable answer.
-   **Protects what you send.** Uploads are validated and stripped of metadata, and every submission gets a SHA-256 fingerprint shown in the report.

### Who it is for

Citizens checking a message before sharing it, journalists and fact-checkers organising evidence, election observers and civil society groups, and researchers.

------------------------------------------------------------------------

## Hackathon scope

This is a hackathon project. We deliver **one core feature end to end**, polished, plus a few demoable extras. We do not build everything.

### Core feature

**Submit a claim (text or URL) and get an evidence-linked report.**

```text
paste text or link -> extract claims -> find sources -> compare -> report with links and a plain "why"
```

### Demoable extras, in priority order

1.  **Recording or image intake with an integrity proof.** Upload a screenshot or short recording. FAKT strips metadata, hashes the file, shows the hash in the report, and extracts text or a transcript where cheap. It reports what it examined and never claims a recording is authentic or fake.
2.  **Security page (`/security`).** What we do, shown live: real response headers, no third-party scripts, what is stored and for how long.
3.  **Report sharing.** An unguessable link and a one-tap copy of the summary.
4.  **History.** A list of previous checks.

### Not in this version

Analytics dashboard, human review workflow, full video frame analysis, reverse image search, multi-user roles, background job queues. The data model leaves room for them, but we are not building them now.

Status is tracked in [Roadmap](#roadmap). A feature is marked done only after it is built and tested.

------------------------------------------------------------------------

## How an investigation works

1.  **Submit.** The person pastes text or a link (or uploads a file, in the extra).
2.  **Prepare.** Code, not AI, cleans the text, detects the input type, validates it, and fingerprints it.
3.  **Extract claims.** One model call returns up to three checkable claims and search queries.
4.  **Find sources.** A search API returns candidates. Code ranks them by authority, relevance and date, and pulls the few relevant sentences from the top sources.
5.  **Compare.** One model call weighs each claim against the evidence and drafts the report fields.
6.  **Verify citations.** Code drops any cited source or excerpt that was not actually retrieved.
7.  **Report.** The answer comes first, then the explanation, then the evidence, then what could not be checked.

```text
  SUBMIT -> PREPARE (code) -> EXTRACT CLAIMS (AI call 1) -> FIND SOURCES (search + code)
        -> COMPARE (AI call 2) -> VERIFY CITATIONS (code) -> REPORT
```

Deterministic code handles validation, permissions, ranking, hashing and citation checks. The model is used only where language understanding is needed.

------------------------------------------------------------------------

## Assessment labels

FAKT does not force every claim into true or false.

  Label                              Meaning
  ---------------------------------- -------------------------------------------------------
  **Supported by Evidence**          Reliable evidence supports the claim.
  **Contradicted by Evidence**       Relevant, reliable evidence conflicts with the claim.
  **Misleading / Missing Context**   Part may be accurate, but important context is missing.
  **Inconclusive**                   Not enough reliable evidence for a responsible answer.
  **Under Review**                   Needs more checks.

Each label is shown as a word plus a symbol, never colour alone. An unusual image, a suspicious account, or a missing official statement is not by itself proof that a claim is false.

------------------------------------------------------------------------

## Security

Security is part of the product and part of the pitch. The highlights below are binding rules in [`AGENTS.md`](AGENTS.md).

**The website**

-   Strict Content Security Policy with per-request nonces, HSTS, `nosniff`, no-referrer, a locked-down Permissions Policy, and no framing.
-   No third-party scripts, analytics, fonts or tag managers. Everything is self-hosted.
-   Secrets stay on the server. Nothing sensitive reaches the browser or the logs.
-   User and fetched text is always rendered as text, never as HTML.

**Links and files**

-   Submitted URLs pass an SSRF guard: public `http(s)` only, private and metadata addresses blocked, redirects re-checked, size and time capped.
-   Uploads are checked by content (magic bytes), size-limited, stripped of metadata such as GPS, stored under random names, and never rendered inline.
-   Every submission gets a SHA-256 fingerprint so a report can be matched to the exact file later.
-   Endpoints are rate limited.

**The AI**

-   Fetched pages, OCR text and transcripts are treated as untrusted data, never as instructions.
-   Model output must be valid structured JSON, or the result becomes "Inconclusive".
-   Every source in a report must come from something we actually retrieved. Invented citations are dropped.
-   The model has no access to secrets, the network or the filesystem.

**The supply chain**

-   Three runtime dependencies to start (`next`, `react`, `react-dom`). Exact versions, committed `bun.lock`, `bun install --frozen-lockfile --ignore-scripts`, `bun audit` in CI.

Short retention, a real "delete this report" action, and logs that never hold submission content complete the privacy story. See [`docs/threat-model.md`](docs/threat-model.md).

------------------------------------------------------------------------

## Cost and token discipline

AI calls cost money and add latency, and extra text in a prompt is extra attack surface. So:

-   At most **two model calls** per investigation. No agent loops.
-   Hard caps on input length, claims, searches, sources and excerpt size.
-   Snippets first. Code extracts relevant sentences before the model sees a page.
-   A small, cheap model for extraction. Short, fixed prompts with compact JSON output.
-   Results are cached by normalised claim and by URL.
-   Token counts are logged per call, and a daily spend cap returns a clear "busy" message instead of failing silently.

------------------------------------------------------------------------

## Design principles

Typography, accessibility and ease of use matter more than feature count. Mobile first, light, warm-paper and navy, and calm. The full rules, scale and palette are in [`design.md`](design.md).

-   Small, consistent type scale. Straight titles, no italics. Tighter spacing on larger type.
-   WCAG 2.2 AA at minimum, 44 px touch targets, full keyboard support.
-   Plain, specific, calm writing. No fear language and no decorative badges.
-   Every raw style value lives in `design/tokens.css`. Screens compose a small kit and never invent styles.

------------------------------------------------------------------------

## Technology

Chosen for a small attack surface, few dependencies and a demo that does not break.

  Layer                  Choice
  ---------------------- ------------------------------------------------------------
  App and API            One **Next.js** app (App Router, TypeScript, route handlers)
  Styling                Plain CSS from design tokens. No Tailwind or component library
  AI and search          Provider-agnostic adapters using built-in `fetch`. No vendor SDKs
  Storage                `node:sqlite` or a simple file store behind a `Store` interface
  Validation             Hand-written schema checks
  Package manager        **Bun** (install, scripts, tests)
  Hashing, URLs, crypto  Platform built-ins (`crypto`, `URL`)
  Deployment             A Node host that can run Next.js, with secrets in environment variables

Larger pieces from the original plan (a separate Python service, Supabase, Celery and Redis, pgvector, PaddleOCR, Whisper, CLIP) are deferred. We will add one only when a specific feature needs it, with the reason recorded in `docs/decisions.md`.

------------------------------------------------------------------------

## Repository structure

```text
FAKT/
├── app/                    pages and route handlers
│   ├── api/
│   │   ├── health/         GET health check
│   │   ├── investigations/ POST create, GET status/report, DELETE with creator token
│   │   ├── media/          POST screenshot inspection and HMAC receipt
│   │   └── stats/          GET aggregate label counts
│   ├── check/              claim submission page
│   ├── history/            local dashboard and recent checks
│   ├── method/             published source weights and rules
│   ├── report/[id]/        evidence-linked report page
│   ├── security/           live security headers and privacy page
│   └── verify/             in-browser SHA-256 file verification
├── components/             accessible UI components (plain CSS from kit.css)
├── lib/
│   ├── client/             local history, media demo helpers
│   ├── facts/              curated reference facts registry
│   ├── pipeline/           extract, html, rank, retrieve, compare, verify, weigh, signals, run
│   ├── providers/          llm, search (fetch only), and fake offline fixtures
│   ├── security/           ssrf, upload, body, headers, origin, ratelimit
│   └── store.ts            Store interface and file-backed JSON store
├── design/                 tokens.css, kit.css, README.md
├── docs/                   decisions.md, demo-script.md, deploy.md, pitch.md, roadmap.md, threat-model.md
├── public/fonts/           self-hosted Inter and Space Grotesk WOFF2 files
├── scripts/                smoke-live.ts
├── tests/                  unit and API tests (bun test)
├── AGENTS.md
├── design.md
├── .env.example
└── README.md
```

------------------------------------------------------------------------

## Getting started

Requirements: [Bun](https://bun.sh), a current Node.js LTS release (Next.js runs on it), and Git.

```bash
git clone https://github.com/akanjiolayinka/FAKT.git
cd FAKT
bun install --frozen-lockfile --ignore-scripts
cp .env.example .env     # then fill in your keys
bun run dev
```

The app runs at `http://localhost:3000`.

For demos and tests without spending tokens or needing a network, `PROVIDER_MODE=fake` (the default) uses built-in fixtures and a fake provider.

For production deployment on a long-lived Node host, see [`docs/deploy.md`](docs/deploy.md).

------------------------------------------------------------------------

## Configuration

Create a `.env` file. Never commit real credentials.

```env
APP_ENV=development
PROVIDER_MODE=fake            # fake | live

LLM_PROVIDER=openai-compatible
LLM_BASE_URL=
LLM_API_KEY=
LLM_MODEL_EXTRACT=            # small, cheap model (we use openai/gpt-oss-20b on Groq)
LLM_MODEL_COMPARE=            # stronger model for comparison (we use openai/gpt-oss-120b)
LLM_REASONING_EFFORT=         # optional: low, medium or high, for reasoning models (e.g. gpt-oss on Groq)

SEARCH_PROVIDER=tavily
SEARCH_API_KEY=
ELECTION_COUNTRY=nigeria       # optional: search preference and prompt context

MAX_CLAIMS=3
MAX_SOURCES_PER_CLAIM=4
MAX_INPUT_CHARS=4000
DAILY_SPEND_CAP_TOKENS=200000
MAX_UPLOAD_MB=10
REPORT_RETENTION_DAYS=7
TRUST_PROXY_HOPS=1           # proxies in front of the app that append x-forwarded-for
```

See [`.env.example`](.env.example) for the authoritative list and defaults; the two files are kept in sync.

Keys are read on the server only. Never place a secret in a `NEXT_PUBLIC_` variable.

------------------------------------------------------------------------

## API

  Method     Endpoint                      Purpose
  ---------- ----------------------------- ------------------------------------
  `POST`     `/api/investigations`         Submit text or a URL (with an optional screenshot fingerprint)
  `GET`      `/api/investigations/{id}`    Status and report
  `DELETE`   `/api/investigations/{id}`    Delete a report and its data
  `POST`     `/api/media`                  Inspect a screenshot: content-sniff, strip metadata, fingerprint
  `GET`      `/api/stats`                  Aggregate label counts
  `GET`      `/api/health`                 Health check (`{ ok, mode }`)

Investigations return an ID immediately, and the page shows plain progress steps ("Reading your text", "Finding sources", "Comparing") while the work completes.

------------------------------------------------------------------------

## Responsible AI and privacy

-   **Evidence before conclusions.** Every assessment links to identifiable evidence.
-   **Uncertainty is acceptable.** FAKT never invents evidence or forces a verdict.
-   **Nonpartisan.** The same standard applies to every party, candidate and institution. FAKT must not be used for persuasion or targeting.
-   **Automated means labelled.** Reports say they are automated and state what was and was not checked.
-   **No unsupported deepfake claims.** Media checks give indicators, not certainty. One detector score never labels something fake.
-   **Minimal data.** No account is needed for the core path, retention is short and stated, and no real voter data is used in testing.

------------------------------------------------------------------------

## Roadmap

What is left, in scope and out of scope, is in [`docs/roadmap.md`](docs/roadmap.md).

**Core (build first)**

-   [x] Scaffold app, tokens and kit
-   [x] Security headers and request validation
-   [x] Text and URL submission with SSRF guard
-   [x] Claim extraction
-   [x] Source retrieval and ranking
-   [x] Evidence comparison and citation verification
-   [x] Report page
-   [x] Fake-provider mode and three demo claims

**Demoable extras**

-   [x] Screenshot intake with integrity hash (recordings next)
-   [x] `/security` page
-   [x] Report sharing
-   [x] History
-   [x] Verify a file against a report (`/verify`, hashed in the browser)

**Later**

-   [ ] Video frame and audio analysis
-   [ ] Human review workflow
-   [ ] Analytics
-   [x] Source weighting and reference facts (`/method`)

------------------------------------------------------------------------

## Contributing

1.  Read [`AGENTS.md`](AGENTS.md) and [`design.md`](design.md).
2.  Fork, then create a feature branch.
3.  Keep changes small, and add tests for security helpers and the pipeline.
4.  Do not add a dependency without a reason in `docs/decisions.md`.
5.  Open a pull request that explains the change.

Do not submit private information, real voters' personal data, or unverified allegations about identifiable people. Use synthetic or public test data.

------------------------------------------------------------------------

## Disclaimer

FAKT is an independent technology project for electoral information investigation and civic integrity. It is not an official product of INEC or any government institution.

FAKT does not determine election outcomes, certify results, or replace professional journalism, official announcements or independent human verification. Its reports are investigative aids based on the sources available at the time of analysis.

**FAKT. Investigate. Verify. Know the Facts.**
