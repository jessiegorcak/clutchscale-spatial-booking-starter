import { NextResponse } from "next/server";
import { sanitizeModelDraft } from "@/components/restaurant/layoutDetect";
import { verifyAdminRequest } from "@/lib/security/adminAuth";
import { getClientIp, getLimiters, isAllowlistedIp, tooManyRequestsJson } from "@/lib/security/rateLimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PROMPT =
  "You are reading a restaurant floor plan or a photo of a dining room. Return ONLY JSON: " +
  '{"walls":[{"x1":0-1,"y1":0-1,"x2":0-1,"y2":0-1}],"tables":[{"x":0-1,"y":0-1,"w":0-1,"h":0-1,"shape":"round|square|rect","seats":number}]}. ' +
  "Coordinates are normalized to the image width/height; x,y is the table centre. Include exterior and interior walls. Do not include chairs as tables.";

function extractJson(text: string): unknown {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]);
  } catch {
    return null;
  }
}

async function callOpenAiCompatible(url: string, key: string, model: string, image: string) {
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: PROMPT },
            { type: "image_url", image_url: { url: image } },
          ],
        },
      ],
    }),
  });
  if (!res.ok) throw new Error("vision http " + res.status);
  const data = await res.json();
  return extractJson(String(data?.choices?.[0]?.message?.content || ""));
}

async function callAnthropic(key: string, model: string, image: string) {
  const m = /^data:(image\/[a-z+]+);base64,(.*)$/i.exec(image);
  if (!m) throw new Error("image must be a data URL");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      max_tokens: 3000,
      messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: m[1], data: m[2] } }, { type: "text", text: PROMPT }] }],
    }),
  });
  if (!res.ok) throw new Error("vision http " + res.status);
  const data = await res.json();
  return extractJson(String(data?.content?.[0]?.text || ""));
}

export async function GET() {
  const configured = Boolean(process.env.OPENAI_API_KEY || process.env.XAI_API_KEY || process.env.ANTHROPIC_API_KEY);
  return NextResponse.json({ ok: true, visionConfigured: configured });
}

export async function POST(req: Request) {
  const auth = verifyAdminRequest(req);
  if (!auth.ok) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  const ip = getClientIp(req);
  if (!isAllowlistedIp(ip)) {
    const rl = getLimiters().aiDetect.check(ip);
    if (!rl.allowed) return tooManyRequestsJson(rl, "AI floor-plan detection quota exceeded. Try again later.");
  }
  const body = await req.json().catch(() => null);
  const image = String(body?.image || "");
  if (!/^data:image\/(png|jpe?g|webp);base64,/i.test(image) || image.length > 8_000_000) {
    return NextResponse.json({ ok: false, fallback: "local", error: "Provide a PNG/JPEG/WebP data URL under 6 MB." }, { status: 400 });
  }
  try {
    let raw: unknown = null;
    if (process.env.OPENAI_API_KEY) raw = await callOpenAiCompatible("https://api.openai.com/v1/chat/completions", process.env.OPENAI_API_KEY, process.env.VISION_MODEL || "gpt-4o-mini", image);
    else if (process.env.XAI_API_KEY) raw = await callOpenAiCompatible("https://api.x.ai/v1/chat/completions", process.env.XAI_API_KEY, process.env.VISION_MODEL || "grok-2-vision-latest", image);
    else if (process.env.ANTHROPIC_API_KEY) raw = await callAnthropic(process.env.ANTHROPIC_API_KEY, process.env.VISION_MODEL || "claude-3-5-sonnet-latest", image);
    else return NextResponse.json({ ok: false, fallback: "local", error: "No vision model configured." });
    const draft = sanitizeModelDraft(raw);
    if (!draft) return NextResponse.json({ ok: false, fallback: "local", error: "Vision model returned no layout." });
    return NextResponse.json({ ok: true, draft });
  } catch (e) {
    return NextResponse.json({ ok: false, fallback: "local", error: e instanceof Error ? e.message : "Vision request failed" });
  }
}
