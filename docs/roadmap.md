# FAKT roadmap

What is left to do, in priority order. Last updated 2026-12-12, at commit `da3564f`.

Sizes are rough: **S** is under half a day, **M** is about a day, **L** is several days.
An item counts as done only when it is built, tested and checked on a real screen.

---

## Where we are

Working and tested (type check plus 103 tests pass):

- **Core path:** paste text or a link, then get a report. Claims are extracted (model call 1), sources are searched and ranked, claims are compared with the evidence (model call 2), invented citations are dropped, code weighs the evidence, and the report shows the answer, the explanation, the evidence and the gaps.
- **Honesty controls:** five labels, each with a symbol. Code weighs the sources and can lower the model's label. Warning signs never change the label. No result is a guarantee. Weights are published on `/method`.
- **Security:** a strict content security policy with a per-request nonce, all headers, an SSRF guard, a rate limit, a daily token cap, capped request bodies, creator-only delete, and signed screenshot receipts.
- **Extras:** `/security`, `/verify`, `/history` dashboard, sharing, screenshot fingerprinting, and offline demo mode with three demo claims.
- **Media upload tabs** (image, video, document): **local simulations only.** Files are fingerprinted in the browser, and the reports use sample sources and are labelled as demonstrations.

---

## In scope: before the demo

### Phase 1: Demo blockers (do these first)

| # | Item | Why | Done when | Size |
|---|---|---|---|---|
| 1.1 | **Run live mode once with real keys** (`bun run smoke:live`) | The core path has only run against the fake provider. The demo must not be the first live run. | The three demo claims and one real URL return sensible reports in live mode. Any failures are fixed. | S |
| 1.2 | **Measure tokens and cost per check** | `docs/demo-script.md` still says TBD, and the pitch claims the tool is cheap to run. | The average tokens and cost over at least five live checks are written into the demo script. | S |
| 1.3 | **Real phone pass** | Mobile first is a core rule and has never been checked on a device. | Paste, progress, report and opening a source all work on a real phone at 320, 360 and 390 px, with no horizontal scroll and 44 px touch targets. | S |
| 1.4 | **Browser console and network check** | A readiness checklist item. "No third-party requests" is part of the security pitch. | Zero console errors and only same-origin requests on `/`, `/check`, a report, `/security` and `/history`. | S |
| 1.5 | **Align the pitch with the build** | The submitted text claims full multimodal checks, manipulation detection, vector search and background workers. None of these exist. Judges may test them. | The pitch says what FAKT does today and puts the rest under "next" (see [Pitch alignment](#pitch-alignment)). | S |
| 1.6 | **Time the 60-second script out loud** | Last checklist item. | Read aloud in under 60 seconds and rehearsed on the demo device. | S |
| 1.7 | **Plan for when the network fails** | Venue Wi-Fi fails. | The demo laptop can switch to `PROVIDER_MODE=fake` in under 10 seconds, and a screen recording of a live run exists. | S |

### Phase 2: Quality and trust (before the demo if time allows)

| # | Item | Why | Done when | Size |
|---|---|---|---|---|
| 2.1 | **Accessibility pass** (`tasks.md` 5.1) | WCAG 2.2 AA is a binding rule. Fixes exist in code but were never checked in a browser. | Keyboard-only run of the core path, 200% zoom with no lost content, screen-reader announcements for progress and errors, and a contrast check on every chip. | M |
| 2.2 | **Real reference facts** | `lib/facts/registry.ts` ships only demo entries. Real official facts make live answers much stronger. | 5–10 entries copied word for word by a person from official electoral pages, with real URLs and review dates. | M |
| 2.3 | **Review the media demo tabs for honesty** | The image, video and document tabs show sample reports. A judge could read them as real analysis. | Each sample report says "demonstration, your file was not examined" before the label, and the tabs are reviewed against the honesty rules. | S |
| 2.4 | **Check every state on a device** | AGENTS.md requires every state to be designed. | Empty, loading, error, inconclusive, rate-limited, spend cap reached, bad link and deleted report are each screenshotted at 360 px and look right. | S |
| 2.5 | **Deploy to a long-lived Node host** | Checks run inside the web process, so serverless hosting will cut them off. | A public HTTPS URL. Headers on `/security` match the live response. Retention sweep confirmed. Keys exist only in the host's environment settings. | M |
| 2.6 | **Use the correct visitor IP behind the host's proxy** | The rate limiter trusts `x-forwarded-for` (known gap). | Rate limiting is tested behind the deployed proxy, and a spoofed header does not get around it. | S |
| 2.7 | **Fix doc drift** | `design.md` still mentions Inter Tight and dark mode in places. README says "planned layout". The repo layout in AGENTS.md is missing the newer pages. | Docs match the code. | S |

### Phase 3: Nice to have, only if Phases 1–2 are done

| # | Item | Why | Size |
|---|---|---|---|
| 3.1 | **Recording intake with a fingerprint** | Extra #1 in AGENTS.md says "screenshot or short recording". Only images are real today. Fingerprint only: no transcript, no verdict. | M |
| 3.2 | **Cheap text extraction from screenshots** | Saves the person retyping the message. Needs an OCR choice recorded in `docs/decisions.md`, with no new runtime dependency unless justified. | M–L |
| 3.3 | **Show token totals in development** | AGENTS.md: "show the total in development". Makes the cost claim easy to show. | S |

---

## Pitch alignment

The submitted application text against the current build. Change the pitch or mark each item as roadmap.

| Pitch says | Build does | Suggested wording |
|---|---|---|
| "Truly multimodal": text, images, video, audio, documents | Checks text and links. Images get metadata removed and a fingerprint. Video and documents are demo simulations. | "Checks messages and links today. Images are fingerprinted and cleaned. Video and audio analysis are next." |
| "Checks media for manipulation artifacts" | Not done, and deliberately so: one detector score must never say "fake". | Remove, or move to "next". |
| "Multi-stage background workers with lightweight vector search" | Checks run inside the web server. No vector search. | "A short, fixed pipeline: two AI calls, everything else is plain code." |
| "Engineered for scale" | Single server, JSON file store, in-memory rate limits. | "Built to stay cheap and predictable: hard caps, caching, a daily spend limit." |
| "Queries authoritative datasets using RAG" | Web search plus a small hand-checked set of reference facts | "Searches the web, ranks official sources first, and checks against hand-verified official facts." |
| Four labels | Five, including Under Review | List all five. |
| Five-step process | Seven steps in the README | Pick one count and use it everywhere. |

What the pitch undersells and should lead with: citations are checked against what we actually retrieved, code weighs the evidence and can overrule the model, the fingerprint can be checked on `/verify`, the headers are shown live on `/security`, and there are only three runtime dependencies.

---

## Out of scope: after the hackathon

These are not built now. The data model leaves room for them. Each one needs a track, and a `docs/decisions.md` entry if it adds a dependency or a service.

### Media analysis (the "multimodal" promise)

| Item | Notes |
|---|---|
| Real image analysis: text from screenshots, reverse-image and perceptual-hash search to find earlier copies | "This image appeared in 2023" is an indicator, not a verdict. |
| Audio transcripts (for example Whisper), then the transcript goes into the normal text pipeline | Transcripts are untrusted data, like web pages. |
| Video: keyframe extraction, transcript, and a search for earlier copies | Never "deepfake: yes/no". Report what was examined. |
| Document intake (PDF): text extraction and a look-alike check against official letterheads | Impersonation of electoral bodies is a common attack. |
| Manipulation indicators (error-level analysis, metadata inconsistency) | Indicators only. Several signals together, shown with their limits. |

These probably need a separate Python worker, which reverses the decision to run one service. Record that in `docs/decisions.md`.

### Evidence and data

| Item | Notes |
|---|---|
| Fetch full pages for the top sources, then pick sentences with code | Fixes "evidence can be shallow" (known gap). Same SSRF guard. |
| A maintained official-facts dataset (election timetables, guidelines, polling-unit data) with a review process | The real version of "authoritative datasets". |
| Vector or hybrid search over that dataset | Only once the dataset is large enough that keyword matching fails. |
| Multi-language support (Yoruba, Hausa, Igbo, Pidgin) | Large reach gain for WhatsApp-style rumours. Needs native-speaker review. |

### Scale and operations

| Item | Notes |
|---|---|
| Hosted database instead of the JSON file store | Swap behind the `Store` interface. |
| Shared rate limits and spend cap (for example Redis) | In-memory limits reset on restart and don't work across servers. |
| Job queue and workers | Needed for media jobs and for running on several servers. |
| Monitoring: error rates, latency, tokens per check, and alerts | Logs already hold IDs, timings and codes, never content. |
| Load test for election-day peaks | Supports the "stays online when it matters" claim. |

### Product and workflow

| Item | Notes |
|---|---|
| Human review workflow (the Under Review label, a reviewer queue, a published correction) | For fact-checker partners. |
| Accounts and roles (citizen, journalist, reviewer, admin) | Use the host's session mechanism. No new auth library. |
| Analytics dashboard: trending claims, regions, formats | Aggregate only, never personal data. |
| WhatsApp or Telegram bot intake | Where rumours actually spread. Needs its own threat model. |
| Browser extension or share-sheet intake | Low priority. |
| Public API for newsrooms and observers | Needs keys, quotas and abuse controls. |

### Security, beyond the hackathon

| Item | Notes |
|---|---|
| External penetration test and a published security contact (`security.txt`) | |
| Malware scanning of fetched pages and uploads | Today they are only ever parsed as text, and uploads are discarded. |
| Signed reports (server key) so a shared report can be proved unaltered | Builds on the existing fingerprint and receipt design. |
| Privacy review against Nigeria's data protection law (NDPA 2023) | Before any real users. |

---

## Never

Ruled out by the honesty rules in AGENTS.md, at any stage:

- A "fake" or "AI-generated" verdict from one detector score.
- A truth percentage or "certain" level.
- Claims that the model cites without us having retrieved the source.
- Third-party analytics, trackers, or scripts from other origins.
- Using real people as test examples for false claims, or using real voter data.
