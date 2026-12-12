# FAKT 60-Second Demo Script

## Overview

- **Target length:** 60 seconds
- **Mode:** Live app or offline demo mode (`FakeLlm` and `FakeSearch` in `lib/providers/fake.ts`)
- **Tokens per investigation:** about 1,150–1,350 for a pasted message (2 model calls, 1 search per claim); about 3,000 for a news article link with 3 claims. Measured live on 2026-12-12 with Groq: `openai/gpt-oss-20b` to extract, `openai/gpt-oss-120b` to compare, `LLM_REASONING_EFFORT=low`.
- **Cost per investigation:** under $0.001 in model fees for a message, under $0.003 for an article. This is the upper bound if every token were billed at the highest reported output rate ($0.71 per million, gpt-oss-120b, Dec 2026; other trackers say $0.60). Confirm on groq.com/pricing. Tavily searches (1–3 per check) come out of the free monthly allowance.
- **Why the larger compare model:** on "INEC has fixed the 2027 presidential election for February 2027, share with everyone", the 20b model answered "Misleading" 3 times out of 3 (it read the presidential and governorship dates as two presidential dates). The 120b model answered Contradicted 3 times out of 3, and the full live demo set (8 claims) came back as expected.
- **Time per investigation:** 2–3.5 s for a message, about 4.5 s for an article.

---

## 60-Second Pitch Script

### 0:00 to 0:12 — Problem

"During an election, people see rumors in group chats and social posts every day. Most fact-check tools give a label with no clear proof, or ask you to trust a website that tracks you. FAKT checks electoral claims and shows you the exact sources, dates, and gaps in plain language."

### 0:12 to 0:28 — Paste

"Here is how it works on a phone. I paste a message someone might share before voting day:

> Polling day has been moved to Friday, share with everyone

I tap Check. FAKT shows each step as it works: reading the claim, finding sources, and comparing them."

### 0:28 to 0:45 — Report

"In a few seconds, the report opens with the answer first: **Contradicted by Evidence**. Below that is a short explanation anyone can read, followed by the sources with dates and quotes, plus what FAKT could not check. Every link and quote is checked against the real pages we fetched, so the model cannot make up a source."

### 0:45 to 1:00 — Security Angle

"And you can verify the tool itself. Every report shows the SHA-256 fingerprint of what you sent, and `/security` shows FAKT's live security headers and that it loads no third-party scripts. Each check uses about twelve hundred tokens and costs under a tenth of a cent, so it stays fast and cheap to run."

---

## If the network fails (switch in under 10 seconds)

Demo mode runs fully offline, using the fake providers and synthetic `.example` sources. Reports are marked as demo results.

1. Stop the server (`Ctrl+C`).
2. Start it in demo mode: `PROVIDER_MODE=fake bun run dev` (this overrides `.env` for this run only).
3. Reload the page and paste one of the three claims below, word for word. Only these three give the prepared labels.
4. Say it plainly: "No network here, so this is FAKT's offline demo mode with sample sources."

Keep a screen recording of a live check on the demo device as a second fallback.

---

## Three Prepared Demo Claims

Use these three claims from `tests/pipeline.test.ts` and `lib/providers/fake.ts` verbatim.

1. **Supported (`supported` — Supported by Evidence)**
   ```text
   Voter registration closes on 30 June at 5pm, do not miss the deadline
   ```

2. **Contradicted (`contradicted` — Contradicted by Evidence)**
   ```text
   Polling day has been moved to Friday, share with everyone
   ```

3. **Inconclusive (`inconclusive` — Inconclusive)**
   ```text
   A candidate secretly owns twelve printing companies
   ```

---

## Readiness checklist

Mirror of the "Demo readiness checklist" in `AGENTS.md`, with how to verify each item before the demo.

- [x] **Clean checkout runs with `bun install --frozen-lockfile --ignore-scripts` and one start command (`bun run dev`).**
  - *How to verify:* Clone into a fresh folder, run `bun install --frozen-lockfile --ignore-scripts`, then run `bun run dev` and load the home page with no errors.
  - *Verified:* deleted `node_modules`, reinstalled with `bun install --frozen-lockfile --ignore-scripts` (29 packages, clean), then `bun run typecheck && bun test` and `bun run dev` all succeeded.
- [x] **A recorded fallback path works with no network (fixtures and fake provider).**
  - *How to verify:* Turn off Wi-Fi or unplug the network, run `bun test tests/pipeline.test.ts`, and run a demo check using the offline `FakeLlm` and `FakeSearch` providers.
  - *Verified:* with no `LLM_*`/`SEARCH_*` keys set (default `PROVIDER_MODE=fake`), submitted all three demo claims below over HTTP end-to-end and got correct labels with zero external calls.
- [ ] **Core path works on a real phone: paste, wait with clear progress, read the report, open a source.**
  - *How to verify:* Open the app on a phone (or a 360 px viewport), paste one of the three demo claims, watch the step status text update, read the label and plain explanation, and tap a source link.
  - *Not verified this pass:* only tested at the HTTP/API level (no browser or device available here); still needs a real visual pass.
- [x] **Three prepared demo claims: one supported, one contradicted, one inconclusive.**
  - *How to verify:* Run all three verbatim claims listed above and confirm they return **Supported by Evidence**, **Contradicted by Evidence**, and **Inconclusive**.
  - *Verified:* all three returned exactly the expected label (`supported`, `contradicted`, `inconclusive`) via the live API.
- [x] **`/security` page is accurate and the headers shown on it are the real ones.**
  - *How to verify:* Open `/security` in the browser and compare the headers listed on the page against the actual HTTP response headers in the browser network tab or `curl -I`.
  - *Verified:* fetched `/`, `/check`, `/security`, `/history` directly and confirmed the CSP/HSTS/Permissions-Policy/etc. headers on the wire match what `/security` displays.
- [ ] **No console errors, no third-party requests (check the network tab), `bun audit` clean at high severity.**
  - *How to verify:* Open browser DevTools (Console and Network tabs) while running a full check and visiting `/security`, confirm zero errors and only same-origin requests, and run `bun audit --audit-level=high`.
  - *Partially verified:* `bun audit --audit-level=high` reports no vulnerabilities across 62 packages. The browser console/network-tab half still needs an actual browser, not just curl.
- [x] **Tokens per investigation and cost per investigation are known and stated in the pitch.**
  - *Verified 2026-12-12:* live runs of the three demo claims, one real claim and one news link (`bun run smoke:live`). See Overview.
  - *Live-mode note:* the three demo claims below are written for **demo mode**. Live, they come back **Inconclusive**, because they name no country or election and the demo reference facts are not used outside demo mode. For a live demo, use real, public claims, e.g. "INEC has fixed the 2027 presidential election for February 2027" (returned Supported live). See "Live demo claims" below.

## Live demo claims (PROVIDER_MODE=live, ELECTION_COUNTRY=nigeria)

Verified live on 2026-12-12 against INEC's own pages. On the morning of the demo, run `bun run facts:verify` (it re-checks every INEC fact word for word against the live pages) and re-run each claim, because INEC can revise its calendar.

1. **Supported:** `The presidential election will hold on 16 January 2027` (Strong evidence, INEC calendar plus news)
2. **Contradicted (the best story):** `INEC has fixed the 2027 presidential election for February 2027`. In February 2026 the news did report 20 February 2027. INEC's calendar now says 16 January 2027, and FAKT explains that the older reports are outdated.
3. **Contradicted:** `You can vote without your PVC using your NIN` or `Polls close at 6pm on election day`
4. **Inconclusive:** `A candidate secretly owns twelve printing companies`
  - *How to verify:* Run a real investigation with the configured provider, read the logged token count, compute the cost, and replace `TBD` in this script with the measured numbers.
- [ ] **A 60-second script exists: problem, paste, report, security angle.**
  - *How to verify:* Read this file aloud with a timer and confirm all four parts fit within 60 seconds.
