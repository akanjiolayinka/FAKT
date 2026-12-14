# FAKT pitch (matches the build)

Use this text for judges, forms and slides. Every statement below matches code in this repository at the date shown. Statements about the future are marked **Next**. If the build changes, update this file in the same commit.

Last checked against the code: 2026-12-14 (voice notes, screenshot text, human review, Telegram and WhatsApp).

---

## One line

FAKT checks electoral claims and shows you the proof: the sources it found, the dates, why it reached its answer, and what it could not check. It is built to be trusted, from the website itself to the files you send it.

## What it does (30 seconds)

Paste a message or a link. FAKT:

1. **Finds the claims.** One AI call pulls out up to three checkable statements.
2. **Gathers evidence.** A web search plus a small set of hand-checked official facts. Code ranks the sources by authority, with official electoral bodies first and social posts last.
3. **Compares.** A second AI call reads the claim against the evidence.
4. **Checks the AI.** Code drops any source or quote the AI cites that we did not actually retrieve. Code then weighs the evidence (type of source, how recent it is, whether sources are independent) and lowers the label if the evidence is too thin to support it, or if the label does not fit what the sources say.
5. **Explains.** The answer first, then two to four plain sentences, then the sources with excerpts, dates and links, then what FAKT could not check.

The answer is one of five labels: **Supported by Evidence**, **Contradicted by Evidence**, **Misleading / Missing Context**, **Inconclusive**, **Under Review**. Each is a word plus a symbol, never colour alone. "Inconclusive" is a respected answer, not a failure.

## Who benefits

- **Voters:** a phone-first way to check a forwarded message before passing it on.
- **Journalists and fact-checkers:** routine claims come back with sources already gathered, dated and quoted, ready to verify by hand.
- **Election observers and civil society:** a quick check of a field report against official publications.
- **Public trust:** every answer shows its working, so people can disagree with the evidence, not just the verdict.

## What makes it different

- **Shows its working.** Not a bare true or false. Every report links to sources you can open, and shows each source's weight and why the label holds. How the weighing works is published on `/method`.
- **The AI is checked by code.** It cannot invent a citation, because citations we didn't retrieve are dropped. It cannot overstate a result, because code lowers labels the evidence can't carry. There is no truth percentage and never "certain".
- **Secure by design, and it shows.** A strict content security policy, no third-party scripts or trackers in the browser, an SSRF guard on every link, rate limits and a daily spend cap, and only three runtime dependencies. `/security` shows the real headers live.
- **Provable integrity.** Every submission gets a SHA-256 fingerprint. Screenshots are checked by their content, have location and camera metadata removed, and are discarded. Short recordings (voice notes, clips up to 3 minutes) are fingerprinted and discarded. Words read from a file are signed, so the report shows whether the person edited them. `/verify` lets anyone check that a file matches a report.
- **Reads AI marks in files.** The file check (`/authenticity`) scans images, audio, video, PDF and Office files for AI tags and Content Credentials (C2PA) in memory. Findings are clues, never a verdict, and a clean result never says a file is real. Optionally, and only if the person ticks the box, an image is sent to Google's AI-image detector.
- **Cheap and predictable.** At most two AI calls per check, with hard limits on input, claims, sources and excerpt length. Identical checks are cached. About 1,200 tokens and under a tenth of a US cent per message check, measured live (`docs/demo-script.md`).

## Honest limits (say these before a judge asks)

- **FAKT checks what is said, not whether a file was edited.** Voice notes and video speech are transcribed, and screenshot words are read, only when the person asks; then the words are checked like any message. FAKT does not judge whether a picture or recording was manipulated. It reads the AI tags a file carries, and tags can be removed, so "no AI marks found" is not proof that a file is real. **Next:** video keyframes and a search for earlier copies of an image, giving indicators, never a "fake" verdict from one score.
- **Some files leave our server, only when asked.** "Get the words" sends the recording, or the screenshot with hidden data removed, to Groq. The optional Google check sends the image to Google. Both are off unless set up, and each needs the person to press a button. Chats on Telegram and WhatsApp pass through those apps.
- **Evidence comes from search snippets plus a small set of curated facts.** **Next:** fetch full pages for the top sources, and grow a maintained official-facts dataset.
- **Runs as one server.** Rate limits and the spend cap live in memory. **Next:** shared limits, a job queue and a hosted database. The code already keeps storage behind an interface to make that swap.
- It is an investigative aid, not an authority, and not affiliated with INEC.

## Why this challenge

Election misinformation moves faster than manual fact-checking, and black-box AI answers ask for trust they haven't earned. FAKT applies search-pipeline and backend engineering to a public-interest problem: a verifier that is fast and cheap enough for voters, and transparent and secure enough for journalists and observers to rely on.

---

## What changed from the submitted application, and why

| Submitted text | Replaced with | Reason |
|---|---|---|
| "Truly multimodal" | Messages, links, voice notes, video speech and screenshots, on the web, Telegram or WhatsApp; files scanned for AI tags | Manipulation analysis and video frames are Next |
| "Checks media for manipulation artifacts" | Removed, now Next with "indicators, never a verdict" | Not built, and one score must never say "fake" |
| "Multi-stage background workers with lightweight vector search" | Two AI calls, with code doing the rest | No workers or vector search exist |
| "Engineered for scale" | "Cheap and predictable", with scale as Next | Single process today |
| "Queries authoritative datasets using RAG" | Web search plus curated official facts | That is what retrieval does today |
| Four labels | Five labels | The build has Under Review |
