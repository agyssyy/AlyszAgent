# AGENTS.md — AlyszAgent

Guide for AI agents (and humans) working in this repository.

## What this is

AlyszAgent is a public chat website: a static HTML/JS front end plus one
serverless function that relays model traffic over the same origin. No build
step, no framework, vanilla JS only.

Live site: https://alagent.vercel.app

## Structure

```
index.html        landing page, hero chat + studio chat markup
css/style.css     all styling (no inline styles elsewhere)
js/hero.js        hero-section chat logic
js/studio.js      studio chat logic, model picker, SSE streaming
api/zen.js        Vercel serverless relay (Node, CommonJS)
vercel.json       rewrite: /zen/:path* -> /api/zen?path=:path*
```

## Request flow

1. Browser calls relative `/zen/v1/models` and `/zen/v1/chat/completions`.
2. `vercel.json` rewrites `/zen/:path*` to `/api/zen?path=:path*`.
3. `api/zen.js` strips the routing-only `?path=`, maps `/zen/v1/*` to the
   gateway's `/v1/*`, injects `Authorization` from the server-side key, and
   streams the answer back (SSE stays streaming, never buffered).

## Provider & naming policy (important)

- The backend is called **Alagent Gateway** everywhere: UI strings, comments,
  README, error copy. Never name the upstream vendor in the client bundle,
  README, or docs; the upstream host lives only in the relay's default
  (base64-encoded) or in environment variables.
- Never commit API keys. The key belongs in Vercel environment variables:
  - `ALAGENT_API_KEY` - gateway access key (legacy alias: `HAROUTER_API_KEY`)
  - `ALAGENT_UPSTREAM` - gateway base URL (legacy alias: `HAROUTER_UPSTREAM`)
  - `ALAGENT_SIGN_SECRET` - HMAC secret for the signed quota/pro cookies
  - `GOPAY_QRIS` - your GoPay QRIS payload string. When set (and no gateway
    keys), checkout switches to manual QR mode: the buyer scans your QR and
    sends the exact invoice amount (base + 100..999 offset, unique per
    invoice).
  - `GOPAY_NAME` - payee name shown in manual QR mode
  - `GOPAY_NUMBER` - GoPay number shown next to the QR
  - `GOPAY_IMAP_HOST`, `GOPAY_IMAP_PORT` (993), `GOPAY_IMAP_USER`,
    `GOPAY_IMAP_PASSWORD` - optional receipt-watcher. When set, `/api/status?
    auto=1` checks this mailbox over IMAP and auto-grants Pro when exactly one
    receipt email in the time window carries the invoice amount. Use a
    dedicated mailbox + app password, filtered to receipts only.
  - `GOPAY_IMAP_SSL` (`0` for plain IMAP), `GOPAY_IMAP_FOLDER` (`INBOX`),
    `GOPAY_IMAP_WINDOW_MIN` (90), `GOPAY_IMAP_POLL_SEC` (60) - watcher tuning.
  - `ADMIN_SECRET` - secret for the owner admin endpoint and approval codes.
    `POST /api/admin/approve/:plan` with header `X-Admin-Key: <ADMIN_SECRET>`
    and optional body `{ "ref": "AG-..." }` returns a signed code
    (`ref.plan.exp.hmac-amount`); the buyer redeems it on the pay page with
    `?code=...`. Without `ADMIN_SECRET` the endpoint always returns 401.
  - `MIDTRANS_SERVER_KEY` - Midtrans server key; when set, checkout uses
    Midtrans Snap (sandbox or production)
  - `MIDTRANS_CLIENT_KEY` - optional Midtrans client key (public)
  - `MIDTRANS_BASE` - optional API base (`https://api.midtrans.com` default;
    `https://api.sandbox.midtrans.com` for sandbox)
  - `TRIPAY_API_KEY`, `TRIPAY_PRIVATE_KEY`, `TRIPAY_MERCHANT_CODE` - Tripay
    merchant credentials (fallback gateway; empty -> mock payment mode)
  - `TRIPAY_BASE` - optional API base (`https://tripay.co.id/api` default;
    `https://tripay.co.id/api-sandbox` for sandbox)
  - `TRIPAY_METHOD` - optional payment channel code (default `QRIS`)
  - `PUBLIC_URL` - optional site origin used for the callback/return URLs
  - `IDR_PER_USD` - optional USD to IDR conversion (default 16500)

## Editing rules

- Keep it vanilla JS/CSS/HTML. No bundler, no package.json, no dependencies.
- Keep the client request path `/zen/v1/*`; it is part of the relay contract.
- The relay must keep streaming responses chunk-by-chunk (do not buffer SSE).
- Keep the relay CommonJS (`module.exports`); Vercel treats `.js` as CJS.
- Model list: the client fetches it live from `/zen/v1/models` and only falls
  back to the embedded list in `js/studio.js` when the relay is unreachable.
  Update the embedded list when the gateway's catalog changes.

## Verifying changes

```bash
curl -s https://alagent.vercel.app/zen/v1/models | head -c 200   # expect model JSON
curl -s -X POST https://alagent.vercel.app/zen/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"deepseek-v4.1-flash-1017","max_tokens":20,"messages":[{"role":"user","content":"say ok"}]}'
```

Expect `200` and a streaming completion. `401 invalid_api_key` means the
`ALAGENT_API_KEY` env var is missing or the deployment predates the change.
`404 NOT_FOUND` means the serverless function did not deploy (check the
project's Root Directory setting - it must be the repo root).

## Deploy

Vercel, framework preset **Other**, no build command, output directory empty,
Root Directory empty (repo root). Redeploy after changing environment
variables; env changes do not apply to existing deployments.
