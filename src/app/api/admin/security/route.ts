import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/security/adminAuth";
import { listBotEvents } from "@/lib/security/botDetection";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = verifyAdminRequest(req);
  if (!auth.ok) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  return NextResponse.json({
    ok: true,
    turnstileEnabled: Boolean(process.env.TURNSTILE_SITE_KEY?.trim() && process.env.TURNSTILE_SECRET_KEY?.trim()),
    botEvents: listBotEvents(100),
  });
}
