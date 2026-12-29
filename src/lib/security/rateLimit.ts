export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSec: number;
  resetAtUnix: number;
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    num = (num << 8) | n;
  }
  return num >>> 0;
}

export function ipMatchesRule(ip: string, rule: string): boolean {
  const cleanIp = ip.trim().replace(/^::ffff:/i, "");
  const cleanRule = rule.trim().replace(/^::ffff:/i, "");
  if (!cleanIp || !cleanRule) return false;
  if (cleanIp === cleanRule) return true;
  if (cleanRule.includes("/")) {
    const [net, bitsStr] = cleanRule.split("/");
    const bits = Number(bitsStr);
    if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
    const ipInt = ipv4ToInt(cleanIp);
    const netInt = ipv4ToInt(net || "");
    if (ipInt === null || netInt === null) return false;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (ipInt & mask) === (netInt & mask);
  }
  return false;
}

export function isAllowlistedIp(ip: string, csv = process.env.RATE_LIMIT_ALLOWLIST || ""): boolean {
  if (!csv.trim()) return false;
  return csv
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .some((rule) => ipMatchesRule(ip, rule));
}

export class SlidingWindowLimiter {
  private buckets = new Map<string, number[]>();

  constructor(private readonly maxRequests: number, private readonly windowMs: number) {}

  check(key: string, now = Date.now()): RateLimitResult {
    const list = (this.buckets.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (list.length >= this.maxRequests) {
      const oldest = list[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.buckets.set(key, list);
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        retryAfterSec,
        resetAtUnix: Math.ceil((oldest + this.windowMs) / 1000),
      };
    }
    list.push(now);
    this.buckets.set(key, list);
    const oldest = list[0] ?? now;
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - list.length),
      retryAfterSec: 0,
      resetAtUnix: Math.ceil((oldest + this.windowMs) / 1000),
    };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}

export class ProgressiveLoginBackoff {
  private states = new Map<string, { failures: number; lockedUntil: number; lastAt: number }>();

  check(key: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
    const st = this.states.get(key);
    if (!st) return { allowed: true, retryAfterSec: 0 };
    if (now - st.lastAt > 30 * 60 * 1000) {
      this.states.delete(key);
      return { allowed: true, retryAfterSec: 0 };
    }
    if (st.lockedUntil > now) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((st.lockedUntil - now) / 1000)) };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  recordFailure(key: string, now = Date.now()): number {
    const prev = this.states.get(key);
    const failures = prev && now - prev.lastAt <= 30 * 60 * 1000 ? prev.failures + 1 : 1;
    const steps = [30, 60, 120, 300, 900];
    const lockedForSec = failures >= 5 ? steps[Math.min(steps.length - 1, failures - 5)] ?? 900 : 0;
    this.states.set(key, {
      failures,
      lockedUntil: lockedForSec > 0 ? now + lockedForSec * 1000 : 0,
      lastAt: now,
    });
    return lockedForSec;
  }

  reset(key: string): void {
    this.states.delete(key);
  }
}

const g = globalThis as unknown as {
  __csSecurityLimiters?: {
    booking: SlidingWindowLimiter;
    holds: SlidingWindowLimiter;
    aiDetect: SlidingWindowLimiter;
    adminLogin: SlidingWindowLimiter;
    loginBackoff: ProgressiveLoginBackoff;
    demoBrowse: SlidingWindowLimiter;
  };
};

export function getLimiters() {
  if (!g.__csSecurityLimiters) {
    g.__csSecurityLimiters = {
      booking: new SlidingWindowLimiter(20, 60 * 1000),
      holds: new SlidingWindowLimiter(45, 60 * 1000),
      aiDetect: new SlidingWindowLimiter(10, 60 * 60 * 1000),
      adminLogin: new SlidingWindowLimiter(8, 15 * 60 * 1000),
      loginBackoff: new ProgressiveLoginBackoff(),
      demoBrowse: new SlidingWindowLimiter(120, 60 * 1000),
    };
  }
  return g.__csSecurityLimiters;
}

export function getClientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]?.trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export function rateLimitHeaders(res: RateLimitResult): Record<string, string> {
  const h: Record<string, string> = {
    "X-RateLimit-Limit": String(res.limit),
    "X-RateLimit-Remaining": String(res.remaining),
    "X-RateLimit-Reset": String(res.resetAtUnix),
  };
  if (!res.allowed && res.retryAfterSec > 0) h["Retry-After"] = String(res.retryAfterSec);
  return h;
}

export function tooManyRequestsJson(res: RateLimitResult, message = "Too many requests. Please slow down."): Response {
  return Response.json(
    { ok: false, error: message, retryAfterSec: res.retryAfterSec },
    { status: 429, headers: rateLimitHeaders(res) }
  );
}
