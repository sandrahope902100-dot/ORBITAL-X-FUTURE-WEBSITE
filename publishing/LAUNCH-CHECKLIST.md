# ORBITAL PUBLISHING — launch control

**Parent venture:** ORBITAL X FUTURE  
**Public route:** https://orbital-x-future.onrender.com/publishing/  
**Current state:** Pre-launch information page only. Orders and payments are disabled.

## Product direction

- First release: an original short-fiction collection.
- Initial format: accessible PDF, with EPUB considered after the first release is validated.
- A product must have a finished manuscript, developmental edit, copy edit, proofread, cover, clear description, format, price, and sample preview before it is listed for sale.
- No copyrighted fan fiction, unlicensed images, copied text, or unlicensed fonts/artwork.
- Do not advertise publication dates or claim a title is available until its final files are approved.

## Payment eligibility — verified public information, account approval still required

PayPal Jamaica currently advertises online checkout and payment links for Jamaican merchants. PayPal's Jamaica developer country table lists Jamaica as able to send, receive and withdraw. This does **not** prove that this specific Personal account has been approved for every Business Checkout/API feature. Confirm the account's Business upgrade, merchant onboarding, supported integration, fees, settlement and dispute options inside the account before implementation.

References:
- https://www.paypal.com/jm/business/accept-payments/checkout
- https://developer.paypal.com/payouts/supported-features
- https://www.paypal.com/jm/business/paypal-business-fees

No PayPal client secret, webhook ID, API credential, bank detail or card data belongs in GitHub, browser JavaScript, public HTML, chat, or client-side environment variables. Use server-side secret storage only.

## Secure purchase and file-delivery acceptance gates

Do not enable a purchase button until every gate below has passed:

- [ ] Confirm PayPal Business account is active and the required Checkout API feature is enabled for this merchant.
- [ ] Confirm one-time payment product support, currencies, merchant fees, chargeback handling, settlement and refund flow.
- [ ] Create server-side orders with a server-owned product ID, amount and currency; never trust a price sent by the browser.
- [ ] Capture and verify each payment on the server. Verify webhook signatures using PayPal's verification endpoint and handle duplicate/replayed events idempotently.
- [ ] Release a file only after the server confirms the matching order is completed and paid. A browser return URL or screenshot is not proof of payment.
- [ ] Store paid files in private object storage. Never expose permanent public file URLs or storage credentials.
- [ ] Issue short-lived, order-bound download links; apply sensible download limits and log issuance.
- [ ] Test successful, declined, cancelled, pending, duplicate, replayed, refunded and disputed payments.
- [ ] Test unauthorised order IDs, modified prices, guessed file URLs, expired links, repeated downloads and cross-customer access.
- [ ] Define refund policy, support contact, privacy notice, retention, copyright/licensing and tax disclosures before taking orders.
- [ ] Complete dummy transactions and refunds in a sandbox; then perform a controlled low-value live test only after account and policy checks.
- [ ] Keep the storefront in pre-launch mode until all tests pass and a human reviews the final customer journey on Android Chrome.

## Operational boundaries

- The current ORBITAL X FUTURE site is a static Render site. A static page alone cannot safely verify a payment or authorise a private download.
- Secure automatic delivery requires a trusted server-side component and private file storage. Do not bolt a PayPal button onto static HTML and call it secure.
- Do not change the live Sasha AI service, its environment variables, or its deployment settings to implement publishing.
- Do not change existing Supabase policies or run historical setup scripts for this project.
- Keep checkout disabled and show the pre-launch status until all gates are evidenced.
- Record each test, result, date and build/commit reference before marking a gate complete.

## Known status at 30 November 2026

- [x] Isolated publishing landing page committed.
- [x] Render deployment of the landing-page commit reported `live`.
- [x] Parent-site navigation entry added.
- [x] Parent sitemap includes the publishing route.
- [x] Parent-site copy corrected to state that the separate business directory remains closed during launch testing.
- [x] No checkout or payment collection is enabled.
- [ ] Independently verify the public route in a normal browser session (the current external verification attempt was inconclusive).
- [ ] Finish and quality-review the first original fiction collection.
- [ ] Confirm PayPal account-level merchant/API eligibility.
- [ ] Implement and security-test server-side payment verification and private download delivery.
- [ ] Complete legal, tax, privacy, customer-support and refund disclosures.
- [ ] Complete end-to-end Android customer testing before launch.

**Go-live rule:** No sale is accepted until payment verification, private delivery, refund handling and the full Android customer journey have passed documented tests.

## API deployment details

- Render service: `orbital-publishing-api-main` (Free plan, Virginia region).
- API URL: https://orbital-publishing-api-main.onrender.com/
- Health route: `/healthz`; configuration route: `/api/status`; catalogue route: `/api/catalog`.
- Dedicated deploy branch: `publishing-api-deploy`; the public OXF static site remains on `main`.
- A first, misconfigured Render service (`orbital-publishing-api`) was created during setup and its build failed; the working service above is the one connected to the storefront. Remove the unused failed service from Render when convenient.
- Checkout is intentionally disabled until secrets, product file, price, merchant approval and end-to-end tests are complete.
- There is no customer email delivery/recovery yet; buyers receive a time-limited link on the PayPal return page.
- See [ENV-SETUP.md](ENV-SETUP.md) for the safe credential and webhook setup procedure.
