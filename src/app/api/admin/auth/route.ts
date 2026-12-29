import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import {
  clearAdminSessionCookie,
  createAdminSessionCookie,
  isAdminAuthConfigured,
  verifyAdminRequest,
} from "@/lib/security/adminAuth";
import { getClientIp, getLimiters, isAllowlistedIp, tooManyRequestsJson } from "@/lib/security/rateLimit";

export const dynamic = "force-dynamic";

function safeEq(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

export async function GET(req: Request) {
  const check = verifyAdminRequest(req);
  return NextResponse.json({
    ok: true,
    authenticated: check.ok,
    configured: isAdminAuthConfigured(),
    mode: check.ok ? check.mode : "locked",
  });
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const limiters = getLimiters();
  if (!isAllowlistedIp(ip)) {
    const bo = limiters.loginBackoff.check(ip);
    if (!bo.allowed) {
      return tooManyRequestsJson(
        { allowed: false, limit: 5, remaining: 0, retryAfterSec: bo.retryAfterSec, resetAtUnix: Math.ceil(Date.now() / 1000) + bo.retryAfterSec },
        `Too many failed admin login attempts. Retry in ${bo.retryAfterSec}s.`
      );
    }
    const rl = limiters.adminLogin.check(ip);
    if (!rl.allowed) return tooManyRequestsJson(rl, "Too many login attempts. Try again later.");
  }

  const expected = process.env.ADMIN_PASSWORD?.trim();
  if (!expected) {
    return NextResponse.json({ ok: false, error: "ADMIN_PASSWORD is not configured on the server." }, { status: 503 });
  }
  const body = (await req.json().catch(() => null)) as { password?: string } | null;
  const provided = typeof body?.password === "string" ? body.password : "";
  if (!provided || !safeEq(expected, provided)) {
    if (!isAllowlistedIp(ip)) limiters.loginBackoff.recordFailure(ip);
    return NextResponse.json({ ok: false, error: "Invalid admin password." }, { status: 401 });
  }

  limiters.loginBackoff.reset(ip);
  const res = NextResponse.json({ ok: true, authenticated: true });
  res.headers.set("Set-Cookie", createAdminSessionCookie(req, "owner"));
  return res;
}

export async function DELETE(req: Request) {
  const res = NextResponse.json({ ok: true, authenticated: false });
  res.headers.set("Set-Cookie", clearAdminSessionCookie(req));
  return res;
}
