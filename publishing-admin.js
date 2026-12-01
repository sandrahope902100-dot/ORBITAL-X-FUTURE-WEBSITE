import { Buffer } from "node:buffer";

const PUBLIC_KEY = "sb_publishable_aNNnBlHcl-GMv3Mh5_UncA_hZ7jUkxw";
const ADMIN_EMAIL = "orbitalxfuture@gmail.com";
const MAX_PDF_BYTES = 35 * 1024 * 1024;
const MAX_COVER_BYTES = 5 * 1024 * 1024;

function reply(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}
function decodeClaims(token) {
  try {
    const part = token.split(".")[1];
    return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch { return null; }
}
async function requireFounder(req) {
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token || token.length > 10000) return null;
  const base = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || PUBLIC_KEY;
  const response = await fetch(base + "/auth/v1/user", {
    headers: { apikey: key, Authorization: "Bearer " + token }
  });
  if (!response.ok) return null;
  const user = await response.json();
  const claims = decodeClaims(token);
  if (!user?.id || user.email?.toLowerCase() !== ADMIN_EMAIL ||
      !user.email_confirmed_at || claims?.aal !== "aal2" ||
      Number(claims?.exp || 0) <= Math.floor(Date.now() / 1000)) return null;
  const check = await fetch(base + "/rest/v1/rpc/is_orbital_founder_identity", {
    method: "POST",
    headers: { apikey: key, Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: "{}"
  });
  if (!check.ok || await check.json() !== true) return null;
  return user;
}
function validProduct(body) {
  const slug = String(body.slug || "").trim().toLowerCase();
  const title = String(body.title || "").trim();
  const description = String(body.description || "").trim();
  const price = Number(body.price);
  const currency = String(body.currency || "").toUpperCase();
  const status = String(body.status || "draft");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 100) return null;
  if (title.length < 2 || title.length > 180 || description.length > 8000) return null;
  if (!Number.isFinite(price) || price < 0 || price > 1000000) return null;
  if (!["USD", "JMD"].includes(currency) || !["draft", "published", "archived"].includes(status)) return null;
  return { slug, title, subtitle: String(body.subtitle || "").slice(0, 300), description, price, currency, file_bucket: "orbital-publications", file_path: body.file_path ? String(body.file_path).slice(0, 500) : null, file_mime_type: "application/pdf", cover_path: body.cover_path ? String(body.cover_path).slice(0, 300) : null, status, updated_at: new Date().toISOString() };
}
export async function handlePublishingAdmin(req, res, url, helpers) {
  const path = url.pathname;
  if (!path.startsWith("/api/admin/")) return false;
  if (!["GET", "POST", "PATCH"].includes(req.method)) { reply(res, 405, { error: "Method not allowed." }); return true; }
  const founder = await requireFounder(req);
  if (!founder) { reply(res, 403, { error: "Founder sign-in with verified two-factor authentication is required." }); return true; }
  try {
    if (req.method === "GET" && path === "/api/admin/products") {
      const rows = await helpers.supa("/rest/v1/orbital_products?select=*&order=created_at.desc");
      reply(res, 200, { products: rows || [] }); return true;
    }
    if (req.method === "GET" && path === "/api/admin/orders") {
      const rows = await helpers.supa("/rest/v1/orbital_orders?select=id,product_id,buyer_email,amount,currency,status,paypal_order_id,paypal_capture_id,paid_at,download_count,download_limit,created_at,orbital_products(title,slug)&order=created_at.desc&limit=200");
      reply(res, 200, { orders: rows || [] }); return true;
    }
    if (req.method === "POST" && path === "/api/admin/cover-upload") {
      const type = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
      const name = String(url.searchParams.get("name") || "").trim().toLowerCase();
      const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
      if (!extensions[type] || !/^[a-z0-9][a-z0-9-]{1,90}\.(jpg|png|webp)$/.test(name) || !name.endsWith("." + extensions[type])) {
        reply(res, 400, { error: "Upload a JPG, PNG or WebP cover using a valid publication filename." }); return true;
      }
      const chunks = []; let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_COVER_BYTES) { reply(res, 413, { error: "Cover image exceeds the 5 MB limit." }); return true; }
        chunks.push(chunk);
      }
      if (!size) { reply(res, 400, { error: "The cover image is empty." }); return true; }
      const coverPath = "books/" + name;
      await helpers.supa("/storage/v1/object/orbital-book-covers/" + coverPath.split("/").map(encodeURIComponent).join("/"), {
        method: "POST",
        headers: { "Content-Type": type, "x-upsert": "true" },
        body: Buffer.concat(chunks)
      });
      reply(res, 200, { cover_bucket: "orbital-book-covers", cover_path: coverPath }); return true;
    }
    if (req.method === "POST" && path === "/api/admin/upload") {
      const type = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
      const name = String(url.searchParams.get("name") || "").trim().toLowerCase();
      if (type !== "application/pdf" || !/^[a-z0-9][a-z0-9-]{1,90}\.pdf$/.test(name)) { reply(res, 400, { error: "Upload a PDF using a valid publication filename." }); return true; }
      const chunks = []; let size = 0;
      for await (const chunk of req) { size += chunk.length; if (size > MAX_PDF_BYTES) { reply(res, 413, { error: "PDF exceeds the 35 MB upload limit." }); return true; } chunks.push(chunk); }
      if (!size) { reply(res, 400, { error: "The uploaded PDF is empty." }); return true; }
      const filePath = "books/" + name;
      await helpers.supa("/storage/v1/object/orbital-publications/" + filePath.split("/").map(encodeURIComponent).join("/"), {
        method: "POST",
        headers: { "Content-Type": "application/pdf", "x-upsert": "true" },
        body: Buffer.concat(chunks)
      });
      reply(res, 200, { file_bucket: "orbital-publications", file_path: filePath, size }); return true;
    }
    if (req.method === "POST" && path === "/api/admin/products") {
      const body = await helpers.bodyJson(req);
      const product = validProduct(body);
      if (!product || !product.file_path) { reply(res, 400, { error: "Complete the publication details and upload its PDF before saving." }); return true; }
      const rows = await helpers.supa("/rest/v1/orbital_products", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(product) });
      reply(res, 201, { product: rows?.[0] || null }); return true;
    }
    const productMatch = path.match(/^\/api\/admin\/products\/([0-9a-f-]{36})$/i);
    if (req.method === "PATCH" && productMatch) {
      const body = await helpers.bodyJson(req);
      const product = validProduct(body);
      if (!product) { reply(res, 400, { error: "Check the publication details and try again." }); return true; }
      const rows = await helpers.supa("/rest/v1/orbital_products?id=eq." + encodeURIComponent(productMatch[1]), { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(product) });
      if (!rows?.length) { reply(res, 404, { error: "Publication not found." }); return true; }
      reply(res, 200, { product: rows[0] }); return true;
    }
    reply(res, 404, { error: "Admin route not found." }); return true;
  } catch (error) {
    console.error("[publishing-admin]", error.message);
    reply(res, 500, { error: "The publishing admin request could not be completed." });
    return true;
  }
}
