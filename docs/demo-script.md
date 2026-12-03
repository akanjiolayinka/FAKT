# FAKT 60-Second Demo Script

## Overview

- **Target length:** 60 seconds
- **Mode:** Live app or offline demo mode (`FakeLlm` and `FakeSearch` in `lib/providers/fake.ts`)
- **Tokens per investigation:** TBD
- **Cost per investigation:** TBD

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

"And you can verify the tool itself. Every report shows the SHA-256 fingerprint of what you sent, and `/security` shows FAKT's live security headers and that it loads no third-party scripts. Each check uses about TBD tokens and costs TBD, so it stays fast and cheap to run."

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

- [ ] **Clean checkout runs with `bun install --frozen-lockfile --ignore-scripts` and one start command (`bun run dev`).**
  - *How to verify:* Clone into a fresh folder, run `bun install --frozen-lockfile --ignore-scripts`, then run `bun run dev` and load the home page with no errors.
- [ ] **A recorded fallback path works with no network (fixtures and fake provider).**
  - *How to verify:* Turn off Wi-Fi or unplug the network, run `bun test tests/pipeline.test.ts`, and run a demo check using the offline `FakeLlm` and `FakeSearch` providers.
- [ ] **Core path works on a real phone: paste, wait with clear progress, read the report, open a source.**
  - *How to verify:* Open the app on a phone (or a 360 px viewport), paste one of the three demo claims, watch the step status text update, read the label and plain explanation, and tap a source link.
- [ ] **Three prepared demo claims: one supported, one contradicted, one inconclusive.**
  - *How to verify:* Run all three verbatim claims listed above and confirm they return **Supported by Evidence**, **Contradicted by Evidence**, and **Inconclusive**.
- [ ] **`/security` page is accurate and the headers shown on it are the real ones.**
  - *How to verify:* Open `/security` in the browser and compare the headers listed on the page against the actual HTTP response headers in the browser network tab or `curl -I`.
- [ ] **No console errors, no third-party requests (check the network tab), `bun audit` clean at high severity.**
  - *How to verify:* Open browser DevTools (Console and Network tabs) while running a full check and visiting `/security`, confirm zero errors and only same-origin requests, and run `bun audit --audit-level=high`.
- [ ] **Tokens per investigation and cost per investigation are known and stated in the pitch.**
  - *How to verify:* Run a real investigation with the configured provider, read the logged token count, compute the cost, and replace `TBD` in this script with the measured numbers.
- [ ] **A 60-second script exists: problem, paste, report, security angle.**
  - *How to verify:* Read this file aloud with a timer and confirm all four parts fit within 60 seconds.
