# ORBITAL PUBLISHING — safe environment setup

**Do not paste secrets into ChatGPT, GitHub, the website, or a browser field.** Add them directly in the Render Dashboard.

## 1. Open the correct Render service

Open the API service's Environment page:

https://dashboard.render.com/web/srv-dc6mm1dg1s2s73d32h50

This is the working service named `orbital-publishing-api-main`. The earlier service named `orbital-publishing-api` is misconfigured and not connected to the storefront.

Already configured:
- `SUPABASE_URL=https://xhjtvtnhimqjgdmrxbzf.supabase.co`
- `SITE_ORIGIN=https://orbital-x-future.onrender.com`
- `PAYPAL_ENV=sandbox`

Add the following values directly in Render:

| Variable | Where to get it |
|---|---|
| `SUPABASE_SECRET_KEY` | Supabase project Settings → API Keys → create/copy a server-only secret key. Never use the publishable key here. |
| `PAYPAL_CLIENT_ID` | PayPal Developer Dashboard → Apps & Credentials → Sandbox app |
| `PAYPAL_CLIENT_SECRET` | Same Sandbox app; keep private |
| `PAYPAL_WEBHOOK_ID` | PayPal Developer Dashboard after registering the webhook below |
| `PUBLISHING_CHECKOUT_ENABLED` | Leave unset or `false` until the sandbox and file tests pass |

If a new Supabase secret key is unavailable, the legacy `service_role` key can be used as `SUPABASE_SERVICE_ROLE_KEY` server-side only. Prefer the new secret key. Never add either key to browser code or GitHub.

## 2. Register the PayPal sandbox webhook

In PayPal Developer Dashboard, create a Sandbox webhook pointing to:

`https://orbital-publishing-api-main.onrender.com/api/paypal/webhook`

Subscribe to:
- `PAYMENT.CAPTURE.COMPLETED`
- `PAYMENT.CAPTURE.REFUNDED`

Copy the generated webhook ID into Render as `PAYPAL_WEBHOOK_ID`.

## 3. Keep checkout gated

Do not set `PUBLISHING_CHECKOUT_ENABLED=true` until:
- the Supabase secret key is installed;
- PayPal sandbox credentials and webhook ID are installed;
- the final publication file is uploaded to the private bucket;
- the product has an approved price/currency and a published catalogue row;
- successful, declined, cancelled, pending, duplicate webhook, refund, download-limit and unauthorized-access tests pass on Android Chrome.

The API refuses orders when checkout is not explicitly enabled or when a product has no private file.

## 4. Live payments are a separate approval gate

Only after PayPal confirms this merchant account can use live Business Checkout and settlement:
- set `PAYPAL_ENV=live`;
- set `PAYPAL_LIVE_ENABLED=true`;
- keep `PUBLISHING_CHECKOUT_ENABLED=false` until the live configuration is independently verified;
- run a controlled low-value live test and refund it before opening sales.

Do not assume that a Personal PayPal account or the public Jamaica merchant documentation automatically grants this specific account API access.

## 5. Product file storage

Upload only the final, proofread PDF or EPUB to the private Supabase Storage bucket:

`orbital-publications`

Suggested object path:

`when-the-island-listened/v1/when-the-island-listened.pdf`

The bucket is private. Do not make it public and do not place a public object URL in the storefront. The product record must reference the exact bucket path. Only then can the API issue a short-lived signed download URL after a verified paid order.

## Current limitations

- No product file or published catalogue entry exists yet.
- No PayPal credentials or Supabase secret key are installed on the API service.
- No buyer email receipt or download-recovery flow is implemented; the immediate delivery link appears after the PayPal return/capture step and expires after 10 minutes.
- A six-test Render smoke suite validates configuration gates only; it is not an end-to-end payment test.
