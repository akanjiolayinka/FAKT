# Decisions

Short records of choices that depart from the obvious or from the README.

- **One Next.js app, no Python service, queue or database server.** Fewer parts, smaller attack surface, a demo that starts with one command. Revisit if media analysis needs Python.
- **Bun for install, scripts and tests.** Owner's choice. Next.js still runs on Node. Install scripts are off (`--ignore-scripts`) and `trustedDependencies` stays empty.
- **`@types/bun` dev dependency.** Gives types for `bun:test`. Dev only, maintained by the Bun team.
- **`@types/react-dom` dev dependency.** Needed by `tests/provenance-ui.test.tsx` for `react-dom/server`.
  Why: dev only, maintained by DefinitelyTyped.
- **`ignoreScripts = true` in `bunfig.toml`.** Turns off package install scripts by default even when `--ignore-scripts` is omitted.
  Why: blocks postinstall supply-chain scripts without relying on CLI flags.
- **Plain CSS kit instead of Tailwind or shadcn.** Every value lives in `design/tokens.css`, a test enforces it, and there is nothing extra to audit.
- **File-backed JSON store behind a `Store` interface.** Survives restarts, no database to run. Swap in a hosted store if we deploy to several servers.
- **Search snippets, not full pages.** Cuts tokens and attack surface. Excerpts are chosen by code before the model sees them.
- **Two model calls at most.** Extract and compare. Failures retry once, then return Inconclusive.
- **Fake provider mode is the default.** `PROVIDER_MODE=fake` runs offline with synthetic sources on `.example` domains and marks reports as demo results. Live mode needs all keys or the API answers 503.
- **Images are fingerprinted, not analysed.** We remove metadata, hash, and discard the file. No OCR dependency, and no claim that an image is real or fake. The person pastes the text they want checked.
- **Image, video, and document tabs are local simulations.** Files are hashed in the browser, never uploaded or analyzed; their reports use synthetic `.example` sources and are labeled as demonstrations.
  Why: This gives the demo a media flow without claiming checks that the current pipeline does not perform.
- **CSP allows `blob:` only for local image and media previews.** No new external origins are allowed.
  Why: Browser-created object URLs are needed to preview selected files while keeping them on the device.
- **CSP is strict unless `next dev`.** `next.config.ts` sets `FAKT_DEV` from the Next phase, so production never falls back to relaxed rules by accident. (Bun sets `NODE_ENV=development` by default, so `NODE_ENV` was not safe to rely on.)
- **Pill buttons everywhere, white primary.** See `design/README.md`.
- **Hero photograph is optional.** No licensed photo is in the repo yet. The landing page shows one if `public/images/hero.jpg` exists. Add a real, licensed photo and credit it in `public/images/CREDIT.txt`; the landing page reads and shows that credit automatically.
- **Report deletion needs a creator-only token, not just the link.** A report link is meant to be shared, so link-knowledge alone cannot be the bar for deleting someone else's report. `createInvestigation` returns a one-time `deleteToken`; only its SHA-256 lives on the record. The browser that created a report keeps the token in its local history and sends it as `X-Delete-Token` on delete; the Delete button itself only renders when that browser holds the token.
- **A screenshot's integrity claims must be provable, not just well-formed.** `POST /api/media` signs its result (type, both hashes, removed-labels) with a short-lived HMAC receipt; `POST /api/investigations` refuses any attached `media` without a valid, matching receipt. Otherwise a client could submit a fabricated hash and a fabricated "removed: location data" claim on a report it never actually ran through the real stripping code.
- **Light theme from the team deck.** Owner asked for light, no dark mode. Tokens switched to warm paper and navy, titles to Space Grotesk (OFL, self-hosted), labels to solid chips. Replaces the dark Dice/Photon direction.
- **Code weighs the evidence, the model only reads it.** `lib/pipeline/weigh.ts` gives each verified source a weight (tier by domain x recency x independence) and checks whether the evidence can carry the model's label; thin or split evidence downgrades it, and the report shows the change. Weights are published on `/method` from the same constants.
- **Curated reference facts, matched by keywords.** `lib/facts/registry.ts` holds short statements copied from official pages with a URL and a reviewed date. Only demo entries ship; real ones must be copied from the official page by a person. They count as official-tier sources.
- **Warning signs never change the label.** `lib/pipeline/signals.ts` flags urgency, share pressure, capitals and unnamed sources as context only.
- **No result is a guarantee.** Strength stops at "Strong evidence"; there is no percentage or "certain" level, and every report, the dashboard and the copied summary say so.
- **Rate-limit visitor key reads `x-forwarded-for` from the right.** Proxies append, so only the last `TRUST_PROXY_HOPS` entries (default 1) are ours; the left-most entry is whatever the client sent and let anyone rotate a fake address for a fresh bucket.
  Why: Next.js 16 has no `request.ip` and only fills the header from the socket when it is missing.
- **Groq with `openai/gpt-oss-20b` for both model calls, `LLM_REASONING_EFFORT=low`.** Cheapest capable model available; about 1,100 tokens and 2–3 s per check. Without a low effort the reasoning used the whole 300-token extract cap on article links and returned nothing.
  Why: the effort setting is optional and only sent when set, so other providers are unaffected.
- **A provider 429 is shown as "busy, try again in a minute", not a generic error.** Free-tier per-minute limits are expected under load and are not the person's fault.
- **First real reference facts were copied from inecnigeria.org by Claude in the browser, at the Owner's request.** Five statements, word for word (table cells joined with " — "), reviewed 2026-12-12. The Owner should spot-check them against the pages before the demo.
  Why: the registry rule says a person copies them; the Owner delegated it, so the deviation is recorded here.
- **Reference facts are marked "OFFICIAL REFERENCE (checked <date>)" in the compare prompt, and a newer official position outranks older reports.** Without it, the model called INEC's revised calendar (16 Jan 2027) "mixed" against February 2026 news of 20 Feb 2027, and earlier even labelled the outdated claim Supported.
- **`ELECTION_COUNTRY` (optional) sets Tavily's country preference and tells the extract step the country and today's date.** Without it, an unscoped claim ("registration is still open until January") pulled foreign sources, the query guessed "2024", and the result was a wrong Supported.

- **File authenticity checks read tags and ask Google only for images.** The scan (lib/security/provenance.ts) reads C2PA presence, IPTC source-type declarations, tool names and generator settings in images, audio, video, PDF and Office files. Results are indicators, never a verdict, and a clean result never says a file is real. Google Verify AI (GOOGLE_CLOUD_PROJECT_ID, GOOGLE_SERVICE_ACCOUNT_JSON) is optional, images only, runs only when the visitor ticks the box, and sends the file to Google.
- **No SynthID check for audio or video.** Google offers no public API for it, so FAKT points people to Google's own checker instead of faking a result. Revisit if access opens.
- **Office files are read with a bounded in-house zip reader (lib/security/zip.ts), not a package.** It reads only docProps/*.xml, caps each entry at 256 KB, and takes only the Application and custom properties, so author names and body text never count as an AI tool. About 70 lines replaces a dependency.
- **C2PA signatures are verified only for images, by Google.** For other files FAKT reports that credentials are present and says the signature was not verified.
- **Recordings are fingerprinted and their length read, nothing else.** MP4/MOV/M4A, WebM, OGG (WhatsApp voice notes) and WAV, up to 25 MB and 3 minutes. The header parsers are about 150 lines of our own code, so there's no media library. Files with an unreadable length are refused, because AGENTS.md requires a duration limit.
  Why: the file is never stored or shown, so there is no metadata to strip; reports must not claim a recording was cleaned or examined. MP3 is left out because its length cannot be read reliably from the header.
- **Compare with `openai/gpt-oss-120b`, extract with `openai/gpt-oss-20b`.** In a live browser test the 20b model mislabelled a demo claim 3 times out of 3, and the 120b model got it right 3 times out of 3, at about the same token count. AGENTS.md allows a stronger compare model when tests show it matters.
- **Code refuses a "missing context" label that the evidence cannot carry.** If every cited source backs the claim, the claim becomes Inconclusive, and the overall label must be backed by a claim, the same as for Supported and Contradicted.

- **2026-12-14, Owner scope override: build what the deck promises.** Transcripts of voice notes and video speech, text from screenshots, Nigerian fact-check sources, human review, and Telegram/WhatsApp intake move from "out of scope" to the build. Why: the Owner decided the pitch should describe a working product, not a roadmap; video frame analysis, reverse image search and "signs of editing" stay out (cost, and no honest detector).
- **2026-12-14, a third model call only when a file's words are asked for.** Speech-to-text (Groq `whisper-large-v3-turbo`) or reading a screenshot (Groq `qwen/qwen3.8-27b`) runs once, before the usual two calls, and only when the person presses the button. Why: it turns a file into text the core path already checks; it has its own rate limit and daily caps so it cannot eat the claim-check budget.
