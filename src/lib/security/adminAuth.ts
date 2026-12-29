import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE_NAME = "cs_admin_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function safeEq(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

function hmacHex(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

function sessionSecrets(): string[] {
  return [
    process.env.ADMIN_SESSION_SECRET,
    process.env.ADMIN_SESSION_SECRET_PREVIOUS,
    process.env.ADMIN_PASSWORD,
    process.env.ADMIN_API_KEY,
  ].filter((s): s is string => Boolean(s && s.trim()));
}

export function isAdminAuthConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD?.trim() || process.env.ADMIN_API_KEY?.trim());
}

export function createAdminSessionCookie(req: Request, actor = "admin"): string {
  const secret = sessionSecrets()[0];
  if (!secret) throw new Error("ADMIN_SESSION_SECRET or ADMIN_PASSWORD is not configured.");
  const payload = Buffer.from(
    JSON.stringify({ sub: actor, exp: Date.now() + SESSION_TTL_MS, n: randomBytes(12).toString("hex") })
  ).toString("base64url");
  const sig = hmacHex(secret, payload);
  const isHttps =
    req.url.startsWith("https://") ||
    req.headers.get("x-forwarded-proto") === "https" ||
    process.env.NODE_ENV === "production";
  const attrs = [
    `${ADMIN_COOKIE_NAME}=${payload}.${sig}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

export function clearAdminSessionCookie(req: Request): string {
  const isHttps =
    req.url.startsWith("https://") ||
    req.headers.get("x-forwarded-proto") === "https" ||
    process.env.NODE_ENV === "production";
  const attrs = [`${ADMIN_COOKIE_NAME}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

export function verifyOriginCsrf(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || new URL(req.url).host).toLowerCase();
  const origin = req.headers.get("origin");
  if (origin && origin !== "null") {
    try {
      return new URL(origin).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  return true;
}

export function verifyAdminRequest(req: Request): { ok: true; actor: string; mode: string } | { ok: false; status: number; error: string } {
  if (!verifyOriginCsrf(req)) {
    return { ok: false, status: 403, error: "Cross-origin admin request blocked by CSRF protection." };
  }

  // 1. Bearer or X-Admin-Key API key
  const apiKey = process.env.ADMIN_API_KEY?.trim();
  const authHeader = req.headers.get("authorization") || "";
  const providedKey = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : (req.headers.get("x-admin-key") || "").trim();
  if (apiKey && providedKey && safeEq(apiKey, providedKey)) {
    return { ok: true, actor: "api-key", mode: "api_key" };
  }

  // 2. Signed HttpOnly session cookie (supports dual-secret grace period)
  const cookieHeader = req.headers.get("cookie") || "";
  const token = cookieHeader.match(/(?:^|; )cs_admin_session=([^;]+)/)?.[1] || "";
  if (token) {
    const dot = token.indexOf(".");
    if (dot > 0) {
      const payload = token.slice(0, dot);
      const sig = token.slice(dot + 1);
      if (sessionSecrets().some((s) => safeEq(hmacHex(s, payload), sig))) {
        try {
          const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { sub?: string; exp?: number };
          if (typeof parsed.exp === "number" && parsed.exp > Date.now()) {
            return { ok: true, actor: String(parsed.sub || "admin"), mode: "cookie" };
          }
        } catch {}
      }
    }
  }

  // 3. Explicit demo bypass only when explicitly opted-in via env
  if (!isAdminAuthConfigured() && process.env.ALLOW_UNAUTH_DEMO_ADMIN === "true") {
    return { ok: true, actor: "demo", mode: "demo_open" };
  }

  return {
    ok: false,
    status: 401,
    error: "Admin authentication required. Sign in via POST /api/admin/auth or supply X-Admin-Key.",
  };
}
