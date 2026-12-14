# Deploying FAKT

FAKT runs as one long-lived Node process. Use a host that keeps the process running, such as a small VM, a container platform, Fly.io, Railway or Render. **Do not use serverless functions**: a check runs in the background after the API answers, and a serverless platform freezes or kills the process at that point.

## Requirements

- Node.js LTS to run Next.js, and Bun to install and build.
- HTTPS in front of the app. Every response sends HSTS, so plain HTTP breaks after the first visit.
- A reverse proxy or platform load balancer that **appends** the client address to `x-forwarded-for`. Most do this by default; for nginx, use `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`.
- A writable folder for `.data/`, kept between restarts. It is git-ignored and never web-served.

## Steps

```bash
bun install --frozen-lockfile --ignore-scripts
bun run check
bun run build
bun run start          # next start, port 3000 by default (set PORT to change)
```

Set the environment variables in the host's settings page, never in a committed file. Use `.env.example` for the list.

| Variable | Production value |
|---|---|
| `PROVIDER_MODE` | `live` for real checks, `fake` for an offline demo |
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL_EXTRACT`, `LLM_MODEL_COMPARE`, `SEARCH_API_KEY` | Required in live mode, or the API answers 503 |
| `TRUST_PROXY_HOPS` | The number of proxies in front of the app that append to `x-forwarded-for`. Usually `1`. Use `2` for a CDN in front of a load balancer. |
| `DAILY_SPEND_CAP_TOKENS` | Your daily token budget |
| `DAILY_DETECTOR_CALLS` | Caps Google Verify AI detector calls per day (default `200`) |
| `MEDIA_RECEIPT_SECRET` | Optional on one server; required when more than one server runs (32+ random characters, generate with `openssl rand -base64 48`) |
| `WHATSAPP_APP_SECRET` | 16+ characters to verify WhatsApp webhook signatures (shorter counts as unset) |
| `REPORT_RETENTION_DAYS` | `7` unless `/security` says otherwise |

`TRUST_PROXY_HOPS` matters. The rate limiter keys each visitor by the entry that your own proxies wrote. If the value is too low, everyone behind the same proxy shares one limit. If it is too high, visitors can forge their address and get around the limit.

## After deploying

1. `curl -sI https://<host>/` shows `content-security-policy` (with a nonce and no `unsafe-inline`), `strict-transport-security`, `x-content-type-options`, `referrer-policy`, `permissions-policy`, `cross-origin-opener-policy`.
2. Open `/security` and confirm the headers listed there match step 1.
3. `curl -s https://<host>/api/health` returns `{"ok":true,"mode":"live"}` (or `fake`).
4. Run one demo claim on a phone and confirm that the report opens.
5. Send eight investigation requests quickly from one machine and confirm the seventh and eighth get a 429, then repeat with a different made-up `X-Forwarded-For` value and confirm they still get a 429.

## Known limits

The rate limiter and the spend cap live in memory. They reset on restart and are not shared between instances, so **run one instance**. Shared limits are backlog item OS-shared_limits_queue.
