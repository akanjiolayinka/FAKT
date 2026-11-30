# Design: FAKT hackathon MVP

## Architecture
One Next.js app (App Router, TypeScript), managed with Bun. Route handlers run the pipeline; pages render reports. Storage sits behind a `Store` interface (file-backed JSON in `.data/`, memory fallback). Providers are `fetch` adapters with a fake mode.

```
POST /api/investigations
  validate -> rate limit -> normalise + hash -> cache hit? -> create record (status running)
  -> [pipeline] extract (LLM 1) -> retrieve (search + fetch + sentence scoring) -> compare (LLM 2)
  -> verify citations -> save report
GET /api/investigations/:id    status + report
DELETE /api/investigations/:id remove
```

The POST returns `{ id }` immediately; the pipeline continues in the same process and the page polls `GET` every 1.5 s. (No queue for the hackathon.)

## Modules
- `lib/config.ts` env parsing with defaults and caps.
- `lib/validate.ts` request schema checks.
- `lib/types.ts` Investigation, Claim, Evidence, Report, Label.
- `lib/store.ts` Store interface + file/memory implementation, retention sweep.
- `lib/security/ssrf.ts` URL and IP checks, safe fetch with redirect, size and time caps.
- `lib/security/ratelimit.ts` in-memory token bucket per IP.
- `lib/security/headers.ts` builds CSP and header set; used by the Next.js proxy file.
- `lib/pipeline/` `extract.ts`, `retrieve.ts`, `compare.ts`, `verify.ts`, `run.ts`.
- `lib/providers/` `llm.ts`, `search.ts`, `fake.ts`.
- `app/` landing, `/check`, `/report/[id]`, `/history`, `/security`.
- `design/` `tokens.css`, `kit.css`, `README.md`.

## Data model
```
Investigation { id, createdAt, status: queued|running|done|error, input: {kind,text,url?}, sha256,
  claims: Claim[], report?: Report, tokens: number, error?: string }
Claim { id, text, query }
Evidence { claimId, source, url, date?, excerpt, stance: supports|contradicts|context }
Report { label, summary, explanation, perClaim[{claimId,label,evidence[]}], gaps[], checkedAt }
```

## Prompts (token plan)
Static instruction first, data in delimited blocks, JSON-only output with short field names and enumerated labels. Snippets are pre-scored by code. Output tokens are capped per call.

## Error handling
Every failure maps to a plain message and a status code. Model or search failure yields an Inconclusive report with the reason, never a raw error.

## Testing
`bun test` on: SSRF checks, validation, citation verification, pipeline with fake providers, a token test for `kit.css` (no colour literals, required tokens exist).
