import { NextResponse } from "next/server";
import { book, cancelReservation, getVenue } from "@/lib/floorStore";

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
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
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
  return NextResponse.json(res, { status: 201 });
}

export async function DELETE(req: Request) {
  const sp = new URL(req.url).searchParams;
  const ok = cancelReservation(sp.get("venue") || "marlowe-vine", sp.get("id") || "");
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}
