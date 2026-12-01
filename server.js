import http from "node:http";
import { handlePublishingAdmin } from "./publishing-admin.js";
import { URL } from "node:url";
import { Buffer } from "node:buffer";
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";

const PORT = Number(process.env.PORT || 10000);
const SITE_ORIGIN = process.env.SITE_ORIGIN || "https://orbital-x-future.onrender.com";
const BUCKET_DEFAULT = "orbital-publications";
const SIGNED_URL_SECONDS = 600;
const PAYPAL_BASE = process.env.PAYPAL_ENV === "live"
  ? "https://api-m.paypal.com"
  : "https://api-m.sandbox.paypal.com";

export function configStatus(env = process.env) {
  const missing = [];
  if (!env.SUPABASE_URL) missing.push("SUPABASE_URL");
  if (!(env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY)) missing.push("SUPABASE_SECRET_KEY");
  if (!env.PAYPAL_CLIENT_ID) missing.push("PAYPAL_CLIENT_ID");
  if (!env.PAYPAL_CLIENT_SECRET) missing.push("PAYPAL_CLIENT_SECRET");
  if (!env.PAYPAL_WEBHOOK_ID) missing.push("PAYPAL_WEBHOOK_ID");
  if (env.PUBLISHING_CHECKOUT_ENABLED !== "true") missing.push("PUBLISHING_CHECKOUT_ENABLED");
  if (env.PAYPAL_ENV === "live" && env.PAYPAL_LIVE_ENABLED !== "true") missing.push("PAYPAL_LIVE_ENABLED");
  return { configured: missing.length === 0, checkoutEnabled: missing.length === 0, missing };
}

function json(res, status, body, extra = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra });
  res.end(JSON.stringify(body));
}
function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && origin === SITE_ORIGIN) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Order-Token, Authorization");
}
async function bodyJson(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 12000) throw new Error("Request too large");
  }
  return raw ? JSON.parse(raw) : {};
}
function supaHeaders(extra = {}) {
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = { apikey: key, "Content-Type": "application/json", ...extra };
  // New sb_secret keys must be sent as apikey only; legacy service_role JWTs also need Authorization.
  if (key && !key.startsWith("sb_secret_")) headers.Authorization = "Bearer " + key;
  return headers;
}
async function supa(path, options = {}) {
    const base = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const response = await fetch(base + path, { ...options, headers: supaHeaders(options.headers || {}) });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!response.ok) throw new Error("Database/storage request failed (" + response.status + ")");
  return data;
}
async function paypalToken() {
  const credentials = Buffer.from(process.env.PAYPAL_CLIENT_ID + ":" + process.env.PAYPAL_CLIENT_SECRET).toString("base64");
  const response = await fetch(PAYPAL_BASE + "/v1/oauth2/token", {
    method: "POST",
    headers: { Authorization: "Basic " + credentials, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials"
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) throw new Error("PayPal authentication failed");
  return data.access_token;
}
async function paypal(path, method = "GET", payload, requestId) {
  const token = await paypalToken();
  const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
  if (requestId) headers["PayPal-Request-Id"] = requestId;
  const response = await fetch(PAYPAL_BASE + path, {
    method, headers, ...(payload ? { body: JSON.stringify(payload) } : {})
  });
  const data = await response.json();
  if (!response.ok) throw new Error("PayPal request failed (" + response.status + ")");
  return data;
}
function exactAmount(actual, expected, currency) {
  return actual && actual.currency_code === currency &&
    Number(actual.value).toFixed(2) === Number(expected).toFixed(2);
}
function captureFrom(order) {
  return order?.purchase_units?.[0]?.payments?.captures?.find(c => c.status === "COMPLETED") || null;
}
async function createDownloadUrl(order) {
  if (order.status !== "paid") throw new Error("Payment is not confirmed");
  if (order.download_count >= order.download_limit) throw new Error("Download limit reached");
  const products = await supa("/rest/v1/orbital_products?id=eq." + encodeURIComponent(order.product_id) + "&select=file_bucket,file_path,file_mime_type");
  const product = products?.[0];
  if (!product?.file_path) throw new Error("Publication file is not available yet");
  const bucket = product.file_bucket || BUCKET_DEFAULT;
  const path = product.file_path.split("/").map(encodeURIComponent).join("/");
  const signed = await supa("/storage/v1/object/sign/" + encodeURIComponent(bucket) + "/" + path, {
    method: "POST", body: JSON.stringify({ expiresIn: SIGNED_URL_SECONDS, download: true })
  });
  const signedPath = signed?.signedURL || signed?.signedUrl;
  if (!signedPath) throw new Error("Could not create secure download");
  const claimed = await supa("/rest/v1/rpc/orbital_claim_download", {
    method: "POST",
    body: JSON.stringify({ p_order_id: order.id })
  });
  if (!Array.isArray(claimed) || !claimed.length) throw new Error("Download limit reached");
  return signedPath.startsWith("http") ? signedPath : process.env.SUPABASE_URL.replace(/\/$/, "") + "/storage/v1" + signedPath;
}
async function findOrderById(id) {
  const rows = await supa("/rest/v1/orbital_orders?id=eq." + encodeURIComponent(id) + "&select=*");
  return rows?.[0] || null;
}
async function confirmPaid(order, paypalOrder) {
  const cap = captureFrom(paypalOrder);
  const purchase = paypalOrder?.purchase_units?.[0];
  if (paypalOrder?.status !== "COMPLETED" || !cap ||
      !exactAmount(cap.amount, order.amount, order.currency) ||
      (purchase?.custom_id && purchase.custom_id !== order.id)) {
    throw new Error("PayPal payment does not match this order");
  }
  const merchantId = process.env.PAYPAL_MERCHANT_ID;
  if (merchantId && purchase?.payee?.merchant_id !== merchantId) throw new Error("Payee mismatch");
  const patch = await supa("/rest/v1/orbital_orders?id=eq." + encodeURIComponent(order.id) + "&status=eq.pending", {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      status: "paid", paypal_capture_id: cap.id, paypal_payer_id: paypalOrder?.payer?.payer_id || null,
      paid_at: new Date().toISOString(), updated_at: new Date().toISOString()
    })
  });
  if (patch?.length) return patch[0];
  const latest = await findOrderById(order.id);
  if (latest?.status === "paid") return latest;
  throw new Error("Order could not be marked paid");
}
const ipHits = new Map();
function rateLimited(req) {
  const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown").split(",")[0].trim();
  const now = Date.now();
  const hits = (ipHits.get(ip) || []).filter(t => now - t < 10 * 60 * 1000);
  if (hits.length >= 12) return true;
  hits.push(now); ipHits.set(ip, hits); return false;
}
async function handle(req, res) {
  cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/healthz") return json(res, 200, { ok: true, service: "orbital-publishing-api" });
  if (req.method === "GET" && url.pathname === "/api/status") {
    const state = configStatus();
    return json(res, 200, { service: "orbital-publishing-api", checkoutEnabled: state.checkoutEnabled, configured: state.configured, missingConfigurationCount: state.missing.length });
  }
  if (req.method === "GET" && url.pathname === "/api/catalog") {
    if (!process.env.SUPABASE_URL || !(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)) return json(res, 200, { products: [] });
    const rows = await supa("/rest/v1/orbital_products?status=eq.published&select=slug,title,subtitle,description,price,currency,cover_path&order=created_at.desc");
    const base = (process.env.SUPABASE_URL || "").replace(/\\/$/, "");
    const products = (rows || []).map(product => ({ ...product, cover_url: product.cover_path ? base + "/storage/v1/object/public/orbital-book-covers/" + product.cover_path.split("/").map(encodeURIComponent).join("/") : null }));
    return json(res, 200, { products });
  }
  if (req.method === "POST" && url.pathname === "/api/orders") {
    if (!configStatus().checkoutEnabled) return json(res, 503, { error: "Checkout is not configured yet." });
    if (rateLimited(req)) return json(res, 429, { error: "Too many attempts. Please wait and try again." });
    const body = await bodyJson(req);
    const email = String(body.email || "").trim().toLowerCase();
    const slug = String(body.productSlug || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !/^[a-z0-9-]{2,100}$/.test(slug)) return json(res, 400, { error: "Enter a valid email and publication." });
    const products = await supa("/rest/v1/orbital_products?slug=eq." + encodeURIComponent(slug) + "&status=eq.published&select=id,slug,title,price,currency,file_bucket,file_path");
    const product = products?.[0];
    if (!product || !product.file_path) return json(res, 404, { error: "This publication is not available for purchase." });
    const orderToken = randomBytes(32).toString("hex");
    const orderTokenHash = createHash("sha256").update(orderToken).digest("hex");
    const created = await supa("/rest/v1/orbital_orders", {
      method: "POST", headers: { Prefer: "return=representation" },
      body: JSON.stringify({ product_id: product.id, buyer_email: email, amount: product.price, currency: product.currency, status: "pending", order_token_hash: orderTokenHash })
    });
    const order = created?.[0];
    if (!order) throw new Error("Could not create order");
    try {
      const ppOrder = await paypal("/v2/checkout/orders", "POST", {
        intent: "CAPTURE",
        purchase_units: [{
          custom_id: order.id,
          invoice_id: "OXF-" + order.id,
          description: product.title.slice(0, 127),
          amount: { currency_code: product.currency, value: Number(product.price).toFixed(2) }
        }],
        application_context: {
          brand_name: "ORBITAL PUBLISHING",
          user_action: "PAY_NOW",
          return_url: SITE_ORIGIN + "/publishing/?payment=return&order=" + order.id,
          cancel_url: SITE_ORIGIN + "/publishing/?payment=cancel"
        }
      }, order.id);
      const approval = ppOrder.links?.find(link => link.rel === "approve")?.href;
      if (!ppOrder.id || !approval) throw new Error("PayPal did not return an approval link");
      await supa("/rest/v1/orbital_orders?id=eq." + encodeURIComponent(order.id), {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ paypal_order_id: ppOrder.id, updated_at: new Date().toISOString() })
      });
      return json(res, 200, { orderId: order.id, orderToken, paypalOrderId: ppOrder.id, approvalUrl: approval });
    } catch (error) {
      await supa("/rest/v1/orbital_orders?id=eq." + encodeURIComponent(order.id), {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "failed", updated_at: new Date().toISOString() })
      }).catch(() => {});
      throw error;
    }
  }
  const captureMatch = url.pathname.match(/^\/api\/orders\/([0-9a-f-]{36})\/capture$/i);
  if (req.method === "POST" && captureMatch) {
    if (!configStatus().checkoutEnabled) return json(res, 503, { error: "Checkout is not configured yet." });
    const order = await findOrderById(captureMatch[1]);
    if (!order || !order.paypal_order_id) return json(res, 404, { error: "Order not found." });
    const suppliedToken = String(req.headers["x-order-token"] || "");
    const suppliedHash = createHash("sha256").update(suppliedToken).digest("hex");
    const storedHash = String(order.order_token_hash || "");
    if (!suppliedToken || !storedHash || suppliedHash.length !== storedHash.length ||
        !timingSafeEqual(Buffer.from(suppliedHash), Buffer.from(storedHash))) {
      return json(res, 403, { error: "Order access could not be verified." });
    }
    if (order.status === "refunded" || order.status === "failed") return json(res, 409, { error: "This order cannot be delivered." });
    if (order.status === "paid") return json(res, 200, { downloadUrl: await createDownloadUrl(order) });
    const ppOrder = await paypal("/v2/checkout/orders/" + encodeURIComponent(order.paypal_order_id) + "/capture", "POST", {}, order.id + "-capture");
    const paid = await confirmPaid(order, ppOrder);
    return json(res, 200, { downloadUrl: await createDownloadUrl(paid) });
  }
  if (req.method === "POST" && url.pathname === "/api/paypal/webhook") {
    if (!configStatus().checkoutEnabled) return json(res, 503, { error: "Webhook is not configured." });
    const event = await bodyJson(req);
    const verification = await paypal("/v1/notifications/verify-webhook-signature", "POST", {
      auth_algo: req.headers["paypal-auth-algo"],
      cert_url: req.headers["paypal-cert-url"],
      transmission_id: req.headers["paypal-transmission-id"],
      transmission_sig: req.headers["paypal-transmission-sig"],
      transmission_time: req.headers["paypal-transmission-time"],
      webhook_id: process.env.PAYPAL_WEBHOOK_ID,
      webhook_event: event
    });
    if (verification.verification_status !== "SUCCESS") return json(res, 400, { error: "Webhook signature verification failed." });
    const eventId = String(event.id || "");
    if (!eventId) return json(res, 400, { error: "Missing event ID." });
    try {
      await supa("/rest/v1/orbital_webhook_events", {
        method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ event_id: eventId, event_type: String(event.event_type || "unknown") })
      });
    } catch {
      const prior = await supa("/rest/v1/orbital_webhook_events?event_id=eq." + encodeURIComponent(eventId) + "&select=processing_status");
      if (prior?.[0]?.processing_status === "processed") return json(res, 200, { received: true, duplicate: true });
      await supa("/rest/v1/orbital_webhook_events?event_id=eq." + encodeURIComponent(eventId), {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ processing_status: "received" })
      });
    }
    if (event.event_type === "PAYMENT.CAPTURE.COMPLETED") {
      const ppOrderId = event.resource?.supplementary_data?.related_ids?.order_id;
      if (ppOrderId) {
        const rows = await supa("/rest/v1/orbital_orders?paypal_order_id=eq." + encodeURIComponent(ppOrderId) + "&select=*");
        if (rows?.[0]) {
          const orderDetails = await paypal("/v2/checkout/orders/" + encodeURIComponent(ppOrderId));
          await confirmPaid(rows[0], orderDetails);
        }
      }
    } else if (event.event_type === "PAYMENT.CAPTURE.REFUNDED") {
      const captureId = event.resource?.id;
      if (captureId) await supa("/rest/v1/orbital_orders?paypal_capture_id=eq." + encodeURIComponent(captureId), {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "refunded", updated_at: new Date().toISOString() })
      });
    }
    await supa("/rest/v1/orbital_webhook_events?event_id=eq." + encodeURIComponent(eventId), {
      method: "PATCH", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ processing_status: "processed", processed_at: new Date().toISOString() })
    });
    return json(res, 200, { received: true });
  }
  if (await handlePublishingAdmin(req, res, url, { supa, bodyJson })) return;
  return json(res, 404, { error: "Not found." });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(error => {
    // Do not log request bodies, email addresses, payment payloads or credentials.
    console.error("[publishing-api]", error.message);
    if (!res.headersSent) json(res, 500, { error: "The request could not be completed. Please try again." });
    else res.end();
  });
});
if (process.env.NODE_ENV !== "test") server.listen(PORT, "0.0.0.0", () => console.log("ORBITAL PUBLISHING API listening on " + PORT));
