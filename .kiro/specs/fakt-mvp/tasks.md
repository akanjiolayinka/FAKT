# Tasks: FAKT hackathon MVP

Each milestone ends with: type check and tests pass, commit, push to `origin main`.

## M0 Foundation
- [x] 0.1 Scaffold Next.js app with Bun and exact pinned versions, `.gitignore`, `.env.example`, `bunfig.toml` (exact versions)
- [x] 0.2 `design/tokens.css`, `design/kit.css`, `design/README.md`, token tests
- [x] 0.3 Self-hosted fonts (Inter, Inter Tight) and root layout
- [x] 0.4 Security headers middleware with nonce CSP

## M1 Core safety helpers (R5, R1.3)
- [x] 1.1 `config.ts`, `validate.ts`, `types.ts`
- [x] 1.2 SSRF guard and safe fetch, with tests
- [x] 1.3 Rate limiter and spend cap, with tests
- [x] 1.4 Store interface with file and memory implementations

## M2 Pipeline (R2)
- [x] 2.1 Providers: LLM and search adapters plus fake mode and fixtures
- [x] 2.2 extract, retrieve, compare, verify, run
- [x] 2.3 API routes: POST, GET, DELETE
- [x] 2.4 Pipeline tests with fake providers (three demo claims: supported, contradicted, inconclusive)

## M3 Core UI (R1, R3, R4, R6)
- [x] 3.1 Landing page
- [x] 3.2 Check screen with progress
- [x] 3.3 Report page
- [x] 3.4 Empty, error, inconclusive and rate-limited states

## M4 Extras (R7)
- [x] 4.1 `/security` page with live headers
- [x] 4.2 Report sharing and copy summary
- [x] 4.3 History
- [x] 4.4 Screenshot intake with magic bytes, metadata stripping and SHA-256 (fingerprint only, no OCR)

## M5 Polish and demo
- [x] 5.1 Accessibility pass at 320, 360, 390 and 200% zoom
      (Verified in Chromium at 320, 360, 390, 1280 px and 200% zoom: keyboard-only core path, visible 2 px focus rings, `aria-live`/`role="alert"` announcements, 1 `h1`/page with no skipped levels, 27/27 WCAG 2.2 AA contrast pairs passing, zero overflow, >= 44 px touch targets)
- [x] 5.2 `docs/threat-model.md` and `docs/decisions.md`
- [ ] 5.3 Demo script, `bun audit`, readiness checklist
      (`bun audit --audit-level=high` clean; demo script's three claims, `/security` headers, and clean-install checks verified live — see `docs/demo-script.md`; phone/device pass, browser console check, and real tokens-per-check/cost are still outstanding)
