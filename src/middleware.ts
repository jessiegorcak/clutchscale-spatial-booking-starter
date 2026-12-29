import { NextResponse, type NextRequest } from "next/server";

const SECURITY_HEADERS: Record<string, string> = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' blob: data:; connect-src 'self' https: wss:; worker-src 'self' blob:; frame-src 'self' https://challenges.cloudflare.com; frame-ancestors 'none'; base-uri 'self'",
};

const HEADLESS_RE = /HeadlessChrome|Playwright|Puppeteer|PhantomJS|Selenium|Scrapy|HTTrack|AhrefsBot|SemrushBot/i;
const SEARCH_CRAWLER_RE = /googlebot|bingbot|applebot|duckduckbot/i;

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const ua = req.headers.get("user-agent") || "";

  // Throttle obvious headless scrapers hitting floor-plan/booking demos (while allowing search crawlers)
  if ((pathname.startsWith("/demo/") || pathname.startsWith("/restaurant")) && !SEARCH_CRAWLER_RE.test(ua)) {
    const secChUa = req.headers.get("sec-ch-ua") || "";
    if (HEADLESS_RE.test(ua) || /HeadlessChrome/i.test(secChUa)) {
      const blocked = NextResponse.json(
        { ok: false, error: "Automated scraping of interactive floor-plan demos is not permitted." },
        { status: 429, headers: { "Retry-After": "60", ...SECURITY_HEADERS } }
      );
      return blocked;
    }
  }

  const res = NextResponse.next();
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    res.headers.set(k, v);
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
