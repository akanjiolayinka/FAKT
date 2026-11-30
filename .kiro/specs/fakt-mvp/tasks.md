# Tasks: FAKT hackathon MVP

Each milestone ends with: type check and tests pass, commit, push to `origin main`.

## M0 Foundation
- [ ] 0.1 Scaffold Next.js app with Bun and exact pinned versions, `.gitignore`, `.env.example`, `bunfig.toml` (exact versions)
- [ ] 0.2 `design/tokens.css`, `design/kit.css`, `design/README.md`, token tests
- [ ] 0.3 Self-hosted fonts (Inter, Inter Tight) and root layout
- [ ] 0.4 Security headers middleware with nonce CSP

## M1 Core safety helpers (R5, R1.3)
- [ ] 1.1 `config.ts`, `validate.ts`, `types.ts`
- [ ] 1.2 SSRF guard and safe fetch, with tests
- [ ] 1.3 Rate limiter and spend cap, with tests
- [ ] 1.4 Store interface with file and memory implementations

## M2 Pipeline (R2)
- [ ] 2.1 Providers: LLM and search adapters plus fake mode and fixtures
- [ ] 2.2 extract, retrieve, compare, verify, run
- [ ] 2.3 API routes: POST, GET, DELETE
- [ ] 2.4 Pipeline tests with fake providers (three demo claims: supported, contradicted, inconclusive)

## M3 Core UI (R1, R3, R4, R6)
- [ ] 3.1 Landing page
- [ ] 3.2 Check screen with progress
- [ ] 3.3 Report page
- [ ] 3.4 Empty, error, inconclusive and rate-limited states

## M4 Extras (R7)
- [ ] 4.1 `/security` page with live headers
- [ ] 4.2 Report sharing and copy summary
- [ ] 4.3 History
- [ ] 4.4 Image intake with magic bytes, metadata stripping and SHA-256

## M5 Polish and demo
- [ ] 5.1 Accessibility pass at 320, 360, 390 and 200% zoom
- [ ] 5.2 `docs/threat-model.md` and `docs/decisions.md`
- [ ] 5.3 Demo script, `bun audit`, readiness checklist
