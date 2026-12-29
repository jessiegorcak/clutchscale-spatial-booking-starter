import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { promises as dns } from "node:dns";

export type BotAction = "allow" | "throttle" | "challenge" | "block";

export interface BotEvent {
  id: string;
  ip: string;
  path: string;
  method: string;
  userAgent: string;
  action: BotAction;
  score: number;
  reasons: string[];
  crawlerVerified: boolean;
  createdAt: string;
}

const VERIFIED_CRAWLERS = [
  { name: "Googlebot", ua: /googlebot|adsbot-google/i, suffixes: [".googlebot.com", ".google.com"] },
  { name: "Bingbot", ua: /bingbot|msnbot/i, suffixes: [".search.msn.com"] },
  { name: "Applebot", ua: /applebot/i, suffixes: [".applebot.apple.com"] },
  { name: "DuckDuckBot", ua: /duckduckbot/i, suffixes: [".duckduckgo.com"] },
];

const HEADLESS_PATTERNS = [
  { label: "headless_chrome", re: /HeadlessChrome/i, weight: 45 },
  { label: "playwright_puppeteer", re: /Playwright|Puppeteer|PhantomJS|Selenium|WebDriver/i, weight: 55 },
  { label: "scraper_client", re: /python-requests|Scrapy|Go-http-client|HTTrack|AhrefsBot|SemrushBot/i, weight: 40 },
];

const HONEYPOT_FIELDS = ["_hp_website", "_hp_company", "_hp_email2", "website_url", "hp_field"];

function safeEq(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

function hmacHex(secret: string, data: string): string {
  return createHmac("sha256", secret).update(data).digest("hex");
}

function formSecrets(): string[] {
  return [
    process.env.FORM_SIGNING_SECRET,
    process.env.ADMIN_SESSION_SECRET,
    process.env.ADMIN_SESSION_SECRET_PREVIOUS,
    "clutchscale-demo-form-secret",
  ].filter((s): s is string => Boolean(s && s.trim()));
}

export function issueFormToken(formName: string, now = Date.now()): string {
  const secret = formSecrets()[0]!;
  const payload = Buffer.from(
    JSON.stringify({ f: formName, iat: now, n: randomBytes(8).toString("base64url") })
  ).toString("base64url");
  const sig = hmacHex(secret, payload).slice(0, 32);
  return `${payload}.${sig}`;
}

export function verifyFormToken(
  token: string,
  formName: string,
  minSubmitMs = 1500,
  now = Date.now()
): { ok: true } | { ok: false; reason: string } {
  const dot = token.indexOf(".");
  if (dot <= 0) return { ok: false, reason: "malformed_form_token" };
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!formSecrets().some((s) => safeEq(hmacHex(s, payload).slice(0, 32), sig))) {
    return { ok: false, reason: "invalid_form_token" };
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { f?: string; iat?: number };
    if (parsed.f !== formName || typeof parsed.iat !== "number") return { ok: false, reason: "form_token_mismatch" };
    const elapsed = now - parsed.iat;
    if (elapsed < minSubmitMs) return { ok: false, reason: "submitted_too_fast" };
    if (elapsed > 30 * 60 * 1000) return { ok: false, reason: "form_token_expired" };
    return { ok: true };
  } catch {
    return { ok: false, reason: "unparseable_form_token" };
  }
}

export function checkHoneypot(body: Record<string, unknown> | null | undefined): string | null {
  if (!body || typeof body !== "object") return null;
  for (const field of HONEYPOT_FIELDS) {
    const v = body[field];
    if (typeof v === "string" && v.trim().length > 0) return field;
  }
  return null;
}

export async function verifySearchCrawler(
  ip: string,
  userAgent: string,
  resolver: { reverse: (ip: string) => Promise<string[]>; resolve4: (h: string) => Promise<string[]> } = dns
): Promise<{ claims: boolean; verified: boolean; name?: string }> {
  const rule = VERIFIED_CRAWLERS.find((r) => r.ua.test(userAgent));
  if (!rule) return { claims: false, verified: false };
  const cleanIp = ip.trim().replace(/^::ffff:/i, "");
  if (!cleanIp || cleanIp === "unknown" || cleanIp === "127.0.0.1" || cleanIp === "::1") {
    return { claims: true, verified: false, name: rule.name };
  }
  try {
    const hosts = await resolver.reverse(cleanIp);
    for (const h of hosts) {
      const lower = h.toLowerCase().replace(/\.$/, "");
      if (rule.suffixes.some((s) => lower.endsWith(s))) {
        const ips = await resolver.resolve4(lower).catch(() => [] as string[]);
        if (ips.includes(cleanIp)) return { claims: true, verified: true, name: rule.name };
      }
    }
  } catch {}
  return { claims: true, verified: false, name: rule.name };
}

export async function verifyTurnstile(token: string, ip: string): Promise<{ enabled: boolean; ok: boolean }> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return { enabled: false, ok: true };
  if (!token.trim()) return { enabled: true, ok: false };
  try {
    const form = new URLSearchParams({ secret, response: token.trim() });
    if (ip && ip !== "unknown") form.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    const data = (await res.json()) as { success?: boolean };
    return { enabled: true, ok: Boolean(data.success) };
  } catch {
    return { enabled: true, ok: false };
  }
}

const g = globalThis as unknown as {
  __csBotState?: {
    scores: Map<string, { score: number; updatedAt: number; reasons: string[] }>;
    events: BotEvent[];
  };
};

function botState() {
  if (!g.__csBotState) g.__csBotState = { scores: new Map(), events: [] };
  return g.__csBotState;
}

export function listBotEvents(limit = 50): BotEvent[] {
  return botState().events.slice(0, limit);
}

export function getIpReputation(ip: string, now = Date.now()): number {
  const e = botState().scores.get(ip);
  if (!e) return 0;
  const elapsedMin = Math.max(0, (now - e.updatedAt) / 60_000);
  const decayed = Math.round(e.score * Math.pow(0.5, elapsedMin / 30));
  if (decayed < 1) {
    botState().scores.delete(ip);
    return 0;
  }
  return decayed;
}

export async function evaluatePublicSubmissionBotRisk(input: {
  req: Request;
  ip: string;
  path: string;
  body: Record<string, unknown>;
  formName: string;
}): Promise<{ action: BotAction; score: number; reasons: string[] }> {
  const ua = input.req.headers.get("user-agent") || "";
  const reasons: string[] = [];
  let penalty = 0;

  const crawler = await verifySearchCrawler(input.ip, ua);
  if (crawler.claims && crawler.verified) {
    return { action: "allow", score: 0, reasons: [`verified_${crawler.name}`] };
  }
  if (crawler.claims && !crawler.verified) {
    penalty += 65;
    reasons.push(`spoofed_${crawler.name}`);
  }

  for (const pat of HEADLESS_PATTERNS) {
    if (pat.re.test(ua)) {
      penalty += pat.weight;
      reasons.push(pat.label);
    }
  }
  if (/HeadlessChrome/i.test(input.req.headers.get("sec-ch-ua") || "")) {
    penalty += 50;
    reasons.push("sec_ch_ua_headless");
  }

  const hp = checkHoneypot(input.body);
  if (hp) {
    penalty += 85;
    reasons.push(`honeypot:${hp}`);
  }

  if (typeof input.body._form_token === "string" && input.body._form_token.trim()) {
    const v = verifyFormToken(input.body._form_token, input.formName);
    if (!v.ok) {
      penalty += 55;
      reasons.push(v.reason);
    }
  } else if (typeof input.body._form_started_at === "number") {
    const elapsed = Date.now() - input.body._form_started_at;
    if (elapsed >= 0 && elapsed < 1500) {
      penalty += 55;
      reasons.push("submitted_too_fast");
    }
  }

  if (process.env.TURNSTILE_SECRET_KEY?.trim()) {
    const cfTok = String(input.body["cf-turnstile-response"] || input.body.turnstileToken || "");
    const ts = await verifyTurnstile(cfTok, input.ip);
    if (ts.enabled && !ts.ok) {
      penalty += 60;
      reasons.push("turnstile_failed");
    }
  }

  const prev = getIpReputation(input.ip);
  const next = Math.min(100, prev + penalty);
  if (penalty > 0) {
    botState().scores.set(input.ip, { score: next, updatedAt: Date.now(), reasons });
  }
  const action: BotAction = next >= 80 ? "block" : next >= 55 ? "challenge" : next >= 30 ? "throttle" : "allow";
  if (action !== "allow") {
    botState().events.unshift({
      id: randomBytes(8).toString("hex"),
      ip: input.ip,
      path: input.path,
      method: input.req.method,
      userAgent: ua.slice(0, 240),
      action,
      score: next,
      reasons,
      crawlerVerified: false,
      createdAt: new Date().toISOString(),
    });
    if (botState().events.length > 200) botState().events.length = 200;
  }
  return { action, score: next, reasons };
}
