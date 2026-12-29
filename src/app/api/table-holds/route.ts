import { NextResponse } from "next/server";
import { hold, releaseHold } from "@/lib/floorStore";
import { getClientIp, getLimiters, isAllowlistedIp, tooManyRequestsJson } from "@/lib/security/rateLimit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!isAllowlistedIp(ip)) {
    const rl = getLimiters().holds.check(ip);
    if (!rl.allowed) return tooManyRequestsJson(rl, "Too many table hold requests.");
  }
  const body = await req.json().catch(() => null);
  if (!body?.sessionId) return NextResponse.json({ ok: false, error: "sessionId required" }, { status: 400 });
  const res = hold(String(body.venueId || "marlowe-vine"), {
    tableIds: Array.isArray(body.tableIds) ? body.tableIds.map(String) : [],
    date: String(body.date || ""),
    time: String(body.time || ""),
    party: Number(body.party || 0),
    sessionId: String(body.sessionId),
  });
  if (!res.ok) return NextResponse.json(res, { status: 409 });
  return NextResponse.json(res);
}

export async function DELETE(req: Request) {
  const sp = new URL(req.url).searchParams;
  releaseHold(sp.get("venue") || "marlowe-vine", sp.get("session") || "");
  return NextResponse.json({ ok: true });
}
