import test from "node:test";
import assert from "node:assert/strict";
import { configStatus } from "../server.js";

test("checkout remains disabled when merchant credentials are absent", () => {
  const status = configStatus({});
  assert.equal(status.checkoutEnabled, false);
  assert.equal(status.configured, false);
});

test("sandbox checkout requires server-side Supabase and PayPal credentials", () => {
  const status = configStatus({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SECRET_KEY: "sb_secret_test",
    PAYPAL_CLIENT_ID: "client",
    PAYPAL_CLIENT_SECRET: "secret",
    PAYPAL_WEBHOOK_ID: "webhook",
    PUBLISHING_CHECKOUT_ENABLED: "true",
    PAYPAL_ENV: "sandbox"
  });
  assert.equal(status.checkoutEnabled, true);
});

test("live checkout is blocked unless explicitly enabled", () => {
  const status = configStatus({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SECRET_KEY: "sb_secret_test",
    PAYPAL_CLIENT_ID: "client",
    PAYPAL_CLIENT_SECRET: "secret",
    PAYPAL_WEBHOOK_ID: "webhook",
    PUBLISHING_CHECKOUT_ENABLED: "true",
    PAYPAL_ENV: "live"
  });
  assert.equal(status.checkoutEnabled, false);
  assert.ok(status.missing.includes("PAYPAL_LIVE_ENABLED"));
});
