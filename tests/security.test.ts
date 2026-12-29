import { describe, expect, test } from "bun:test";
import {
  ipMatchesRule,
  isAllowlistedIp,
  ProgressiveLoginBackoff,
  SlidingWindowLimiter,
  tooManyRequestsJson,
} from "../src/lib/security/rateLimit";
import {
  checkHoneypot,
  evaluatePublicSubmissionBotRisk,
  issueFormToken,
  verifyFormToken,
  verifySearchCrawler,
} from "../src/lib/security/botDetection";
import {
  createAdminSessionCookie,
  verifyAdminRequest,
  verifyOriginCsrf,
} from "../src/lib/security/adminAuth";

describe("Next.js Security Hardening", () => {
  test("SlidingWindowLimiter returns 429 with Retry-After and supports CIDR allowlist", () => {
    const rl = new SlidingWindowLimiter(2, 10_000);
    const t0 = 1_700_000_000_000;
    expect(rl.check("203.0.113.10", t0).allowed).toBe(true);
    expect(rl.check("203.0.113.10", t0 + 100).allowed).toBe(true);
    const blocked = rl.check("203.0.113.10", t0 + 200);
    expect(blocked.allowed).toBe(false);
    const res = tooManyRequestsJson(blocked);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThanOrEqual(9);
    expect(ipMatchesRule("10.1.2.3", "10.1.0.0/16")).toBe(true);
    expect(isAllowlistedIp("10.1.2.3", "10.1.0.0/16")).toBe(true);
  });

  test("ProgressiveLoginBackoff locks after 5 consecutive failures", () => {
    const b = new ProgressiveLoginBackoff();
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 4; i++) expect(b.recordFailure("1.1.1.1", t0 + i * 1000)).toBe(0);
    expect(b.recordFailure("1.1.1.1", t0 + 5000)).toBe(30);
    expect(b.check("1.1.1.1", t0 + 6000).allowed).toBe(false);
  });

  test("Honeypot, signed form token min-submit-time, and FCrDNS search crawler verification", async () => {
    expect(checkHoneypot({ _hp_website: "spam.invalid" })).toBe("_hp_website");
    expect(checkHoneypot({ guestName: "Jessie" })).toBeNull();

    const t0 = 1_700_000_000_000;
    const tok = issueFormToken("booking", t0);
    expect(verifyFormToken(tok, "booking", 1500, t0 + 300).ok).toBe(false);
    expect(verifyFormToken(tok, "booking", 1500, t0 + 3000).ok).toBe(true);

    const mockDns = {
      reverse: async (ip: string) => (ip === "66.249.66.1" ? ["crawl-66-249-66-1.googlebot.com"] : ["bad.example"]),
      resolve4: async (h: string) => (h === "crawl-66-249-66-1.googlebot.com" ? ["66.249.66.1"] : ["198.51.100.2"]),
    };
    const legit = await verifySearchCrawler("66.249.66.1", "Mozilla/5.0 (compatible; Googlebot/2.1)", mockDns);
    expect(legit.verified).toBe(true);
    const spoof = await verifySearchCrawler("198.51.100.2", "Mozilla/5.0 (compatible; Googlebot/2.1)", mockDns);
    expect(spoof.verified).toBe(false);

    const botEval = await evaluatePublicSubmissionBotRisk({
      req: new Request("https://demo.clutchscale.com/api/table-reservations", {
        method: "POST",
        headers: { "user-agent": "Mozilla/5.0 HeadlessChrome/125" },
      }),
      ip: "198.51.100.55",
      path: "/api/table-reservations",
      body: { _hp_website: "http://bot.invalid" },
      formName: "restaurant-reservation",
    });
    expect(botEval.action).toBe("block");
  });

  test("Admin auth fails closed, verifies API key and dual-secret signed cookie, and enforces CSRF", () => {
    const prevKey = process.env.ADMIN_API_KEY;
    const prevSec = process.env.ADMIN_SESSION_SECRET;
    const prevOld = process.env.ADMIN_SESSION_SECRET_PREVIOUS;
    process.env.ADMIN_API_KEY = "test-admin-api-key-12345";
    process.env.ADMIN_SESSION_SECRET = "old-admin-secret-0123456789";

    const unauth = verifyAdminRequest(new Request("https://demo.clutchscale.com/api/floor-plan", { method: "PUT" }));
    expect(unauth.ok).toBe(false);

    const apiKeyOk = verifyAdminRequest(
      new Request("https://demo.clutchscale.com/api/floor-plan", {
        method: "PUT",
        headers: { "x-admin-key": "test-admin-api-key-12345" },
      })
    );
    expect(apiKeyOk.ok).toBe(true);

    // Cookie signed with old secret still passes after rotating to new secret + setting PREVIOUS
    const cookie = createAdminSessionCookie(new Request("https://demo.clutchscale.com/api/admin/auth"));
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    process.env.ADMIN_SESSION_SECRET_PREVIOUS = "old-admin-secret-0123456789";
    process.env.ADMIN_SESSION_SECRET = "new-admin-secret-9876543210";
    const cookieOk = verifyAdminRequest(
      new Request("https://demo.clutchscale.com/api/floor-plan", {
        method: "PUT",
        headers: { cookie: cookie.split(";")[0] || "" },
      })
    );
    expect(cookieOk.ok).toBe(true);

    // Cross-origin CSRF blocked
    expect(
      verifyOriginCsrf(
        new Request("https://demo.clutchscale.com/api/floor-plan", {
          method: "PUT",
          headers: { host: "demo.clutchscale.com", origin: "https://evil.example" },
        })
      )
    ).toBe(false);

    process.env.ADMIN_API_KEY = prevKey;
    process.env.ADMIN_SESSION_SECRET = prevSec;
    process.env.ADMIN_SESSION_SECRET_PREVIOUS = prevOld;
  });
});
