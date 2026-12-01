# Decisions

Short records of choices that depart from the obvious or from the README.

- **One Next.js app, no Python service, queue or database server.** Fewer parts, smaller attack surface, a demo that starts with one command. Revisit if media analysis needs Python.
- **Bun for install, scripts and tests.** Owner's choice. Next.js still runs on Node. Install scripts are off (`--ignore-scripts`) and `trustedDependencies` stays empty.
- **`@types/bun` dev dependency.** Gives types for `bun:test`. Dev only, maintained by the Bun team.
- **Plain CSS kit instead of Tailwind or shadcn.** Every value lives in `design/tokens.css`, a test enforces it, and there is nothing extra to audit.
- **File-backed JSON store behind a `Store` interface.** Survives restarts, no database to run. Swap in a hosted store if we deploy to several servers.
- **Search snippets, not full pages.** Cuts tokens and attack surface. Excerpts are chosen by code before the model sees them.
- **Two model calls at most.** Extract and compare. Failures retry once, then return Inconclusive.
- **Fake provider mode is the default.** `PROVIDER_MODE=fake` runs offline with synthetic sources on `.example` domains and marks reports as demo results. Live mode needs all keys or the API answers 503.
- **Images are fingerprinted, not analysed.** We remove metadata, hash, and discard the file. No OCR dependency, and no claim that an image is real or fake. The person pastes the text they want checked.
- **CSP is strict unless `next dev`.** `next.config.ts` sets `FAKT_DEV` from the Next phase, so production never falls back to relaxed rules by accident. (Bun sets `NODE_ENV=development` by default, so `NODE_ENV` was not safe to rely on.)
- **Pill buttons everywhere, white primary.** See `design/README.md`.
- **Hero photograph is optional.** No licensed photo is in the repo yet. The landing page shows one if `public/images/hero.jpg` exists. Add a real, licensed photo and credit it in `public/images/CREDIT.txt`.
