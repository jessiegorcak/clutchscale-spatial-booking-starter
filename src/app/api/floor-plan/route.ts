import { NextResponse } from "next/server";
import { getVenue, savePlan } from "@/lib/floorStore";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const venueId = new URL(req.url).searchParams.get("venue") || "marlowe-vine";
  return NextResponse.json({ ok: true, plan: getVenue(venueId).plan });
}

export async function PUT(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body?.plan) return NextResponse.json({ ok: false, error: "plan required" }, { status: 400 });
  const venueId = String(body.venueId || body.plan.venueId || "marlowe-vine");
  const res = savePlan(venueId, body.plan);
  if (!res.ok) return NextResponse.json(res, { status: 400 });
  return NextResponse.json(res);
}
