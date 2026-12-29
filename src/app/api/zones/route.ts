import { NextResponse } from "next/server";
import { listZones, updateZone } from "@/lib/store";

export async function GET() {
  return NextResponse.json({ ok: true, zones: listZones() });
}

export async function PATCH(req: Request) {
  const body = await req.json();
  const updated = updateZone(String(body.id || ""), body);
  if (!updated) return NextResponse.json({ ok: false, error: "Zone not found" }, { status: 404 });
  return NextResponse.json({ ok: true, zone: updated });
}
