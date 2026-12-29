import { NextResponse } from "next/server";
import { issueFormToken } from "@/lib/security/botDetection";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const formName = new URL(req.url).searchParams.get("form") || "booking";
  return NextResponse.json({
    ok: true,
    token: issueFormToken(formName),
    formName,
    minSubmitMs: 1500,
    turnstileEnabled: Boolean(process.env.TURNSTILE_SITE_KEY?.trim() && process.env.TURNSTILE_SECRET_KEY?.trim()),
    turnstileSiteKey: process.env.TURNSTILE_SITE_KEY?.trim() || null,
  });
}
