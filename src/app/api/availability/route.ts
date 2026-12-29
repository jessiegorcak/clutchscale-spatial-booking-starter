import { NextResponse } from "next/server";
import { getZoneAvailability } from "@/lib/store";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const zoneId = searchParams.get("zoneId") || "";
  const date = searchParams.get("date") || new Date().toISOString().slice(0, 10);
  const slots = getZoneAvailability(zoneId, date);
  if (!slots) return NextResponse.json({ ok: false, error: "Zone not found" }, { status: 404 });
  return NextResponse.json({ ok: true, zoneId, date, slots });
}
