# Security Policy

## Reporting a Vulnerability
Email **security@clutchscale.com** with reproduction steps. Do not open public GitHub issues for security vulnerabilities.

## Security Controls Included
1. **Rate Limiting (`src/lib/security/rateLimit.ts`):** Per-IP sliding windows on booking, table holds, AI floor detection, and admin login (with progressive exponential backoff), returning `429` with `Retry-After` and `X-RateLimit-*` headers. Supports `RATE_LIMIT_ALLOWLIST` (exact IP or IPv4 CIDR).
2. **Layered Bot Detection (`src/lib/security/botDetection.ts` & `src/middleware.ts`):**
   - Honeypot fields and minimum time-to-submit (`>= 1500ms`) via signed short-lived form tokens (`/api/security/form-token`).
   - Headless browser / scraper heuristics throttling automated scrapers hitting `/demo/*` while allowing verified search crawlers (Googlebot, Bingbot, Applebot, DuckDuckBot via FCrDNS).
   - Optional **Cloudflare Turnstile**: automatically activates when `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are set. (Get free keys in Cloudflare Dashboard -> Turnstile -> Add Widget.)
   - Per-IP reputation scoring with admin visibility at `GET /api/admin/security`.
3. **Admin Authentication (`src/lib/security/adminAuth.ts`):**
   - Protects `PUT /api/floor-plan`, `POST /api/floor-detect`, `DELETE /api/table-reservations`, and `GET /api/admin/security`.
   - Supports `ADMIN_PASSWORD` (via `POST /api/admin/auth` setting an `HttpOnly; Secure; SameSite=Lax` HMAC-signed cookie with dual-secret rotation via `ADMIN_SESSION_SECRET_PREVIOUS`) and `ADMIN_API_KEY` (`Authorization: Bearer` or `X-Admin-Key`).
   - Enforces Origin/Host CSRF checks on state-changing admin endpoints.
4. **Transport & Browser Headers (`src/middleware.ts`):** Strict HSTS (`max-age=31536000; includeSubDomains; preload`), CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`.
5. **Automated CI & Pre-Deploy Scanning:** GitHub Actions (`.github/workflows/security.yml`: `npm audit --audit-level=high`, Gitleaks, CodeQL, Trivy, weekly schedule), Dependabot, and `scripts/pre-deploy-security-gate.sh`.
