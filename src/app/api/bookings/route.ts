import { NextResponse } from "next/server";
import { createBooking, listBookings } from "@/lib/store";
import { evaluatePublicSubmissionBotRisk } from "@/lib/security/botDetection";
import { getClientIp, getLimiters, isAllowlistedIp, tooManyRequestsJson } from "@/lib/security/rateLimit";

export async function GET() {
  return NextResponse.json({ ok: true, bookings: listBookings() });
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!isAllowlistedIp(ip)) {
    const rl = getLimiters().booking.check(ip);
    if (!rl.allowed) return tooManyRequestsJson(rl, "Too many booking requests. Please wait.");
  }
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  const bot = await evaluatePublicSubmissionBotRisk({ req, ip, path: "/api/bookings", body, formName: "spatial-booking" });
  if (bot.action === "block" || bot.action === "challenge") {
    return NextResponse.json({ ok: false, error: "Booking blocked by automated abuse protection." }, { status: 403 });
  }
  if (!body.zoneId || !body.guestName || !body.guestEmail || !body.date || !body.time) {
    return NextResponse.json({ ok: false, error: "Missing required booking fields" }, { status: 400 });
  }
  const booking = createBooking({
    zoneId: String(body.zoneId),
    zoneName: String(body.zoneName || body.zoneId),
    venueName: String(body.venueName || "Skyline Rooftop"),
    date: String(body.date),
    time: String(body.time),
    guests: Math.max(1, Number(body.guests || 2)),
    guestName: String(body.guestName),
    guestEmail: String(body.guestEmail),
    notes: String(body.notes || ""),
  });
  return NextResponse.json({ ok: true, booking }, { status: 201 });
}
