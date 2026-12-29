import { NextResponse } from "next/server";
import { book, cancelReservation, getVenue } from "@/lib/floorStore";
import { verifyAdminRequest } from "@/lib/security/adminAuth";
import { evaluatePublicSubmissionBotRisk } from "@/lib/security/botDetection";
import { getClientIp, getLimiters, isAllowlistedIp, rateLimitHeaders, tooManyRequestsJson } from "@/lib/security/rateLimit";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const venueId = sp.get("venue") || "marlowe-vine";
  const date = sp.get("date");
  const v = getVenue(venueId);
  const reservations = v.reservations.filter((r) => !date || r.date === date);
  return NextResponse.json({ ok: true, reservations, holds: v.holds.filter((h) => !date || h.date === date) });
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  let rlHeaders: Record<string, string> = {};
  if (!isAllowlistedIp(ip)) {
    const rl = getLimiters().booking.check(ip);
    if (!rl.allowed) return tooManyRequestsJson(rl, "Too many reservation requests. Please wait a moment.");
    rlHeaders = rateLimitHeaders(rl);
  }
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  const bot = await evaluatePublicSubmissionBotRisk({ req, ip, path: "/api/table-reservations", body, formName: "restaurant-reservation" });
  if (bot.action === "block" || bot.action === "challenge") {
    return NextResponse.json({ ok: false, error: "Reservation blocked by automated abuse protection.", reasons: bot.reasons }, { status: 403 });
  }
  const venueId = String(body.venueId || "marlowe-vine");
  const res = book(
    venueId,
    {
      tableIds: Array.isArray(body.tableIds) ? body.tableIds.map(String) : [],
      date: String(body.date || ""),
      time: String(body.time || ""),
      guests: Number(body.guests || 0),
      guestName: String(body.guestName || ""),
      guestEmail: String(body.guestEmail || ""),
      notes: String(body.notes || ""),
    },
    body.sessionId ? String(body.sessionId) : undefined
  );
  if (!res.ok) return NextResponse.json(res, { status: 409 });
  return NextResponse.json(res, { status: 201, headers: rlHeaders });
}

export async function DELETE(req: Request) {
  const auth = verifyAdminRequest(req);
  if (!auth.ok) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  const sp = new URL(req.url).searchParams;
  const ok = cancelReservation(sp.get("venue") || "marlowe-vine", sp.get("id") || "");
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}
