# ORBITAL PUBLISHING API

Isolated Node.js API for secure digital-publication checkout and delivery. It runs as a separate Render web service and does not share runtime or secrets with Sasha AI or the OXF directory.

## Routes
- `GET /healthz` — process health.
- `GET /api/status` — checkout configuration state (never exposes credential values).
- `GET /api/catalog` — published product metadata only.
- `POST /api/orders` — server-priced PayPal order creation.
- `POST /api/orders/:id/capture` — server-side capture verification and short-lived private download URL.
- `POST /api/paypal/webhook` — PayPal signature verification, idempotent event receipt, paid/refund state updates.

## Required Render environment variables
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` (preferred) or `SUPABASE_SERVICE_ROLE_KEY` (legacy server-only key)
- `PAYPAL_CLIENT_ID`
- `PAYPAL_CLIENT_SECRET`
- `PAYPAL_WEBHOOK_ID`
- `PAYPAL_ENV=sandbox` initially; `live` only after merchant approval and sandbox acceptance tests
- `PAYPAL_LIVE_ENABLED=true` required to enable live mode
- Optional `PAYPAL_MERCHANT_ID` to pin the expected receiving merchant
- Optional `SITE_ORIGIN=https://orbital-x-future.onrender.com`

Never place Supabase secret/service-role keys or PayPal secrets in browser code, GitHub, or customer-visible HTML.

## Current launch limitations
Checkout is disabled until all required server-side secrets are supplied. No product is published until a final PDF/EPUB is stored in the private `orbital-publications` bucket and its product row has a price, currency, file path and published status. The API intentionally refuses to create an order for a product without a file.

The current payment integration is a foundation, not a claim of merchant approval. Sandbox end-to-end, refund, webhook, idempotency, rate-limit, file-access and Android Chrome tests must pass before live checkout. A live account must be explicitly enabled using `PAYPAL_ENV=live` and `PAYPAL_LIVE_ENABLED=true`.

## Deployment
Render service settings: root directory `publishing-api`, runtime Node, build command `npm test`, start command `npm start`. No third-party npm dependencies are required.
