import { NextResponse } from "next/server";
import { createBooking, listBookings } from "@/lib/store";

export async function GET() {
  return NextResponse.json({ ok: true, bookings: listBookings() });
}

export async function POST(req: Request) {
  const body = await req.json();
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
