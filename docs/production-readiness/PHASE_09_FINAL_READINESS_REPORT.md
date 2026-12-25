# CLAIMIT — PHASE 09 FINAL PRODUCTION READINESS REPORT

**Date:** December 25, 2026  
**Workspace Audited:** `E:\ClaimIt AG`  
**Verdict:** **`CODE-LEVEL PRODUCTION READINESS COMPLETE`** *(Not yet live-production deployed — external domain, DNS/HTTPS, MongoDB Atlas Replica Set provisioning, SMTP relay verification, Google OAuth Consent/Origins, and Gemini production keys require Manual Owner Configuration per `docs/production-readiness/PHASE_09_MANUAL_OWNER_CHECKLIST.md`).*

---

## 1. Executive Summary

A full-stack production-readiness audit and hardening pass was completed across ClaimIt's environment variable contract, MongoDB connectivity and transactional safety, JWT & Google OAuth flows, SMTP relay transport, Gemini AI fallback architecture, security headers/CSP/CORS, React SPA build & routing manifests, Express readiness & shutdown behavior, and dependency advisories.

### Key Fixes Implemented During Phase 09
1. **Production SPA Fallback Routing (`front/vercel.json`, `front/public/_redirects`):** Added SPA fallback rewrite rules (`"/((?!assets/|.*\\..*).*)" -> "/index.html"` on Vercel; `/* /index.html 200` on Netlify/Cloudflare Pages) so browser reloads and email verification/password-reset deep links resolve safely without CDN 404s while keeping missing asset paths returning 404.
2. **React Top-Level Error Recovery (`front/src/components/shared/AppErrorBoundary.jsx`, `front/src/App.jsx`):** Added an accessible React ErrorBoundary wrapping `<Suspense><Routes>` inside `<main>` so unexpected UI or stale-chunk errors render a safe recovery screen ("Reload Page" / "Try Again") instead of a blank page without exposing stack traces.
3. **Frontend Bundle Secret-Name Hygiene (`front/src/lib/ai.js`):** Replaced user-facing mentions of backend env variable `GEMINI_API_KEY` (`auth_failed` and `not_configured` fallback messages) with clean user-facing notices.
4. **Bounded Nodemailer SMTP Timeouts (`back/src/services/email.service.js`):** Added configurable explicit `connectionTimeout` (`10s`), `greetingTimeout` (`10s`), and `socketTimeout` (`20s`) via `SMTP_TIMEOUT_MS` so unreachable relays fail within bounded latency.
5. **Reverse-Proxy Socket Timeouts & Instant Idle Connection Drain (`back/src/server.js`):** Set `keepAliveTimeout = 65000 ms` / `headersTimeout = 66000 ms` above common 60-second load-balancer idle limits and invoked `activeServer.closeIdleConnections()` in `shutdownServer()`.
6. **Sanitized Production Environment Templates (`back/.env.production.example`, `front/.env.production.example`):** Added placeholder-only templates covering every production variable.
7. **Automated Verification (`back/src/scripts/phase09ProductionReadiness.test.js` + `front/src/lib/mobileApiAndAuth.test.mjs` Test 13):** Added automated regression coverage for production startup validation, `/api/health`, `/api/ready`, proxy timeouts, SMTP timeouts, SPA manifests, and zero frontend secret leakage.

---

## 2. Overall Phase 09 Area Classifications

| Area | Classification | Basis |
|---|---|---|
| Production Environment Validation Code (`env.config.js`, `proxy.config.js`) | **PASS** | Strict validation rejects missing/weak secrets and `TRUST_PROXY=true` at startup; sanitized templates created. |
| Production Environment Values Provisioning | **NEEDS OWNER ACTION** | Real secrets, URIs, and origins exist outside `ClaimIt AG` and must be provisioned in hosting dashboards. |
| MongoDB Connection, Pool, Indexes & `/api/ready` Code | **PASS** | Pool sizes (`20`/`2`), 10s timeouts, indexes verified in DB, `/api/ready` fails closed (`503`) on disconnect. |
| MongoDB Atlas Cluster, Backups & `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true` | **NEEDS OWNER ACTION** | Requires owner's Atlas Replica Set cluster, least-privilege DB user, IP allowlist, and live tx verification. |
| Authentication, JWT Revocation, OTP & Password Reset Code | **PASS** | HS256 pinning, `tokenVersion` + `passwordChangedAt`, HMAC-SHA256 salted OTP, anti-enumeration (`N-08`). |
| Google OAuth Backend Verification & HTTPS Gate Code | **PASS** | Strict ID token `aud`/`iss`/`exp`/`iat`/`sub` checks; HTTPS enforcement preserved outside `localhost`. |
| Google OAuth Cloud Console Origins & Publishing | **BLOCKED BY DOMAIN** | Requires final production HTTPS domain + Cloud Console Web Client configuration and live test. |
| SMTP Transport, Timeouts & Email Templates | **PASS** | Branded responsive HTML + plain-text fallback, CRLF header sanitization, bounded 10s/20s SMTP timeouts. |
| Live SMTP Relay, Sender Verification, SPF / DKIM / DMARC | **BLOCKED BY DOMAIN** | Requires owner DNS TXT records and live mailbox deliverability check on target domain. |
| Gemini AI Protection, Rate Limits & Deterministic Fallback | **PASS** | Server-only `x-goog-api-key`, 15s request timeout, `N-04` prompt minimization, free-tier model guard, deterministic fallback. |
| Live Gemini Quota & External API Execution | **BLOCKED BY EXTERNAL SERVICE** | External `GEMINI_API_KEY` not executed inside secret-free `E:\ClaimIt AG`. |
| Security Headers, CSP, CORS, Compression, Body Limits & `npm audit` | **PASS** | Strict Helmet + static-host CSP, zero dev/LAN leak in prod, `npm audit` reports `0` vulnerabilities (`back` & `front`). |
| Frontend Production Build, SPA Routing & ErrorBoundary | **PASS** | `npm run build` (`2.00 s`, 0 warnings), SPA rewrites (`vercel.json` + `_redirects`), `<AppErrorBoundary>`, zero secret exposure. |
| Custom Domain, TLS/HTTPS & Deployed Live Smoke / Lighthouse Checks | **BLOCKED BY DOMAIN** | Requires final hosting selection, DNS cutover, TLS verification, and live staging smoke checks. |

---

## 3. Complete Environment Variable Audit

### A. Backend Variables (`back/`)

| Variable | Classification | Production Req | Purpose & Safe Requirements | Behavior If Missing | Sensitive? | Where Configured |
|---|---|---|---|---|---|---|
| `NODE_ENV` | Backend | **Mandatory** (`production`) | Enables strict TLS/CSP/CORS/redacted error logging | Defaults dev mode (`!production`), relaxing dev CORS/CSP — **must set `production`** | No | Backend Host |
| `HOST` / `PORT` | Backend | `PORT` host-assigned | Bind interface (`0.0.0.0`) & HTTP listen port (`5000` fallback) | Defaults `0.0.0.0:5000` | No | Backend Host |
| `MONGO_URI` | Backend | **Mandatory** | Atlas Replica Set URI (`mongodb+srv://...`) | Startup aborts (`INVALID_STARTUP_CONFIG`) | **YES** | Backend Host |
| `MONGO_MAX_POOL_SIZE` / `MONGO_MIN_POOL_SIZE` | Backend | Optional (`20` / `2`) | Controls Mongoose socket pool sizing | Defaults to `20` / `2` | No | Backend Host |
| `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE` | Backend | **Mandatory (`true`)** | Enforces multi-collection ACID delete; forbids silent standalone fallback | Advisory warning; allows non-ACID fallback if non-replica-set DB used | No | Backend Host |
| `JWT_SECRET` | Backend | **Mandatory** | HS256 JWT signing & verification (`>= 32` random chars, `>= 4` unique chars) | Startup aborts in production | **YES** | Backend Host |
| `OTP_HASH_SECRET` | Backend | **Mandatory** | Salted HMAC-SHA256 key for OTP storage (`>= 32` chars in prod) | Startup aborts in production | **YES** | Backend Host |
| `TRUST_PROXY` | Backend | **Mandatory check** | Trusted proxy CIDRs/presets (e.g. `loopback,uniquelocal` or verified hops `1..10`) | Defaults `false` (fails closed; `true`/`*` rejected at startup) | No | Backend Host |
| `CLIENT_URL` | Backend | **Mandatory** | Primary canonical HTTPS frontend origin for CORS & email links | Startup aborts if both `CLIENT_URL` & `ALLOWED_ORIGINS` absent | No | Backend Host |
| `ALLOWED_ORIGINS` | Backend | Conditional | Comma-separated additional allowed HTTPS CORS origins (`www.` etc.) | Only `CLIENT_URL` allowed | No | Backend Host |
| `CSP_REPORT_ONLY` / `CSP_CONNECT_SOURCES` | Backend | Optional (`false` / `""`) | Helmet CSP report-only toggle & strict extra HTTPS `connect-src` origins | Strictly enforces `'self'` + Google GSI only | No | Backend Host |
| `GOOGLE_CLIENT_ID` | Backend | Conditional (OAuth) | Web OAuth Client ID for `OAuth2Client.verifyIdToken` (`aud` check) | Advisory warning; `/api/auth/google` returns `503 GOOGLE_AUTH_NOT_CONFIGURED` | Low (public ID) | Backend + Frontend |
| `EMAIL_PROVIDER` / `SMTP_HOST` / `SMTP_PORT` | Backend | Conditional (Email) | Relay host config (`brevo` -> `smtp-relay.brevo.com:587`) | Defaults `brevo` relay host/port; mail disabled without auth | No | Backend Host |
| `SMTP_USER` / `SMTP_PASS` / `SMTP_TIMEOUT_MS` | Backend | Conditional (Email) | SMTP credentials & timeouts (`10000ms` connect/greeting, `20000ms` socket) | Registration OTP / reset / contact return `503 EMAIL_NOT_CONFIGURED` | **YES** (`SMTP_PASS`) | Backend Host |
| `EMAIL_FROM` / `EMAIL_FROM_NAME` / `CONTACT_TO_EMAIL` | Backend | Conditional (Email) | Verified domain sender (`no-reply@...`) & contact recipient | Falls back to `SMTP_USER` or rejects placeholder in prod mail | No | Backend Host |
| `AI_ENABLED` / `AI_PROVIDER` / `GEMINI_MODEL` | Backend | Optional | Feature toggle (`true`), provider (`gemini`), free-tier model (`gemini-2.5-flash`) | Defaults enabled + auto-resolves approved Flash model | No | Backend Host |
| `GEMINI_API_KEY` | Backend | Conditional (AI) | Server-side API key (`x-goog-api-key` header) | Advisory warning; deterministic fallback keeps app usable | **YES** | Backend Host |
| `AI_REQUEST_TIMEOUT_MS` | Backend | Optional (`15000`) | Gemini `fetch` AbortController timeout | Defaults `15000 ms` | No | Backend Host |
| `ADMIN_EMAILS` / `ADMIN_USER_IDS` / `ADMIN_API_KEY` | Backend | Optional (Admin) | Authorizes closed-scheme & quality-summary endpoints | Returns `403` to standard users | **YES** (`ADMIN_API_KEY`) | Backend Host |
| `SCHEDULER_TIMEZONE` | Backend | Optional (`Asia/Kolkata`) | Cron schedule timezone for notification sweeps | Defaults `Asia/Kolkata` | No | Backend Host |
| Rate Limit & OTP Tuning (`*_WINDOW_MS`, `*_MAX`, `RATE_LIMIT_MAX_BUCKETS`) | Backend | Optional | Route-specific rate-limit thresholds (`rateLimit.middleware.js`, `auth/user/ai/contact.routes.js`) | Safe hardened defaults apply automatically | No | Backend Host |

### B. Frontend Build Variables (`front/` — Embedded Publicly in Bundle)

| Variable | Classification | Production Req | Purpose & Safety | Behavior If Missing | Sensitive? | Where Configured |
|---|---|---|---|---|---|---|
| `VITE_API_URL` | Frontend | Required for split-origin | Full backend `/api` HTTPS URL (`https://api.yourdomain.example/api`). Used by `api.js` and `vite.config.js` `dist/_headers` injector | On HTTPS, falls back to same-origin `${origin}/api` (works ONLY with reverse proxy) | No (public) | Frontend CI/Build |
| `VITE_GOOGLE_CLIENT_ID` | Frontend | Conditional (OAuth) | Public Google OAuth Web Client ID passed to `accounts.google.com/gsi/client` | Google Sign-In button stays disabled/uninitialized | No (public ID) | Frontend CI/Build |
| `VITE_DEV_ALLOWED_HOSTS` | Frontend | **Dev-only (omit in prod)** | Comma-separated dev tunnel hostnames (`server.allowedHosts`) | Defaults `[]` (IPv4/IPv6/`localhost` still allowed in Vite dev) | No | Local Dev Only |

---

## 4. MongoDB Atlas Production Readiness

- **Connection & Pool (`back/src/config/db.js`):** Explicit `maxPoolSize: 20`, `minPoolSize: 2`, `serverSelectionTimeoutMS: 10000`, `connectTimeoutMS: 10000`, `family: 4`. Disconnection via `disconnectDB()` runs safely during `shutdownServer()`.
- **Transactions (`back/src/controllers/user.controller.js`):** `deleteUserCascadeAtomic()` inspects `db.admin().command({ hello: 1 })` for `setName` / `isdbgrid`. With `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true`, standalone servers lacking transactions fail closed with HTTP `503 TRANSACTION_REQUIRED` rather than silently executing non-atomic cascading deletes. **MongoDB Atlas Replica Set (`mongodb+srv://...`) IS mandatory for atomic account deletion in production.**
- **Indexes:** Phase 08 compound/ESR indexes (`Scheme`, `Claim`, `SavedScheme`, `Notification`, `Conversation`, `ChatMessage`, `EmailDelivery`, `User`) verified in DB with `totalDocsExamined` improvements and zero `COLLSCAN`/`SORT` regressions. After Atlas cluster seeding/migration, run `Model.syncIndexes()` via controlled maintenance script to remove any legacy redundant indexes.
- **Health vs Readiness (`back/src/routes/index.routes.js`):** `GET /api/health` (liveness `200 ok`) vs `GET /api/ready` (`200 ready` when `mongoose.connection.readyState === 1`, else `503 DATABASE_UNAVAILABLE`).

---

## 5. Authentication & Google OAuth Readiness

- **Email / Password / OTP Auth (`back/src/controllers/auth.controller.js`):**
  - 6-digit registration/email-change OTPs stored via salted HMAC-SHA256 (`OTP_HASH_SECRET`), 10-minute TTL, atomic max-attempt lockout, 60s resend cooldown, consistent anti-enumeration responses (`N-08`).
  - POST-only `/api/auth/verify-email` (`GET` returns `405`, `SEC-08`).
  - `JWT_SECRET` pinned to `HS256`, `7d` expiration, server-side revocation via `tokenVersion` + `passwordChangedAt` (`SEC-04`), fail-closed `503` if DB unavailable.
  - Password reset tokens hashed via SHA-256 (~15m TTL, single-use, upgrades Google-only account to `authProvider: "both"` cleanly while incrementing `tokenVersion`).
  - JWT stored strictly in `localStorage` (`rememberMe=true`) or `sessionStorage` (`rememberMe=false`) — no insecure auth cookies are issued by the backend (`csrf` cookie surface absent).
- **Google OAuth (`back/src/services/googleAuth.service.js`, `front/src/lib/googleAuth.js`):**
  - Backend strictly verifies signature via `OAuth2Client.verifyIdToken`, checking `aud`, `iss`, `exp`, `email_verified === true`, non-whitespace `sub`, and `maxTokenAgeSeconds: 600` on sensitive re-auth (`N-03`).
  - Pending account pre-hijacking prevention (`SEC-01`) + fresh Google re-auth before primary email change/deletion remain enforced.
  - Frontend `getGoogleOriginContextWarning()` preserves strict **HTTPS-or-localhost-only** Google Sign-In restriction (no OAuth secret exists in frontend).

---

## 6. SMTP & Email Delivery Readiness

- **`back/src/services/email.service.js`:**
  - Supports Brevo (`smtp-relay.brevo.com:587`) / custom SMTP (`secure: port === 465`, STARTTLS on `587`), sanitizes headers against CRLF injection (`sanitizeHeaderText`), enforces explicit `connectionTimeout: 10000`, `greetingTimeout: 10000`, and `socketTimeout: 20000` (overridable via `SMTP_TIMEOUT_MS`).
  - Fails closed with HTTP `503 EMAIL_NOT_CONFIGURED` / `502` without leaking SMTP credentials, supported by persistent retry queue (`EmailDelivery` with `nextRetryAt`).
  - **Owner Requirements:** Verified custom sending domain + `EMAIL_FROM` + `SPF` + `DKIM` + `DMARC` DNS records + live inbox vs spam verification before launch (`NEEDS OWNER ACTION`).

---

## 7. AI / Gemini Integration Readiness

- **`back/src/services/ai/ai.provider.js`, `ai.context.service.js`:**
  - `GEMINI_API_KEY` stays strictly server-side (sent via `x-goog-api-key` header, scrubbed by `redactSecrets()` and `redactSensitiveText()`).
  - Enforces free-tier Flash model allowlist (`APPROVED_FREE_TIER_MODELS`), blocks paid Pro/Ultra/Opus/Gemma models, `15s` request timeout, bounded retry on 5xx, 5-minute 429 cooldown, prompt-injection screening, and `N-04` profile minimization before calling Gemini.
  - When AI is unconfigured, disabled, or quota-exhausted, Discovery (`/api/schemes`), Eligibility (`/api/eligibility`), and My Claims remain fully operational using deterministic database rules.

---

## 8. Production Security Configuration & Dependency Audit

- **Security Controls Active (`PASS`):** Helmet headers + strict production CSP (`script-src 'self' https://accounts.google.com/gsi/client`, no `'unsafe-eval'`, no `'unsafe-inline'` scripts, `object-src 'none'`, `frame-ancestors 'none'`, `upgrade-insecure-requests`), zero LAN/dev leak into production CSP or CORS, `req.secure`-gated HSTS (`max-age=31536000`), `TRUST_PROXY` CIDR/hop validation, route-scoped rate limiting (`Map` capped at `5000` buckets), `16kb`/`8kb`/`100kb` body limits, Regex escaping (`SEC-06`), single-line secret-redacted production error logging (`SEC-07`), and MongoDB-level `getMyClaims` pagination (`Phase 08` closure).
- **Dependency Security Audit (`npm audit`):**
  - `back/`: **`found 0 vulnerabilities`** (`nodemon`'s transitive `minimatch` cleanly overridden to `^11.0.8` in `package.json`).
  - `front/`: **`found 0 vulnerabilities`**.

---

## 9. Frontend & Backend Production Readiness Details

- **Frontend (`front/`):** Vite `8.4.5` production bundle (`vite build` in `2.00 s`), preloaded initial JS `346.52 kB` (`110.80 kB` gzip), route-level lazy loading + `<AppErrorBoundary>`, `resolveApiBaseUrl()` uses `VITE_API_URL` or `${loc.origin}/api` on HTTPS with **zero `http://localhost` fallback**, `<picture>` WebP optimization, SPA fallback configured in both `vercel.json` and `public/_redirects`, zero backend env strings/secrets in `dist/assets/*.js`.
- **Backend (`back/`):** `startServer()` runs `assertValidStartupConfig()` BEFORE connecting to MongoDB and loading Express, binds `0.0.0.0`, sets `keepAliveTimeout = 65000 ms` / `headersTimeout = 66000 ms`, attaches `SIGINT`, `SIGTERM`, `unhandledRejection`, and `uncaughtException` handlers calling idempotent `shutdownServer()` (`stopNotificationSchedulers()`, `closeIdleConnections()`, `server.close()`, `disconnectDB()`).

---

## 10. Recommended Deployment Architecture

- **Recommended Topology (Clear Separation of Concerns & Zero Vendor Lock-In):**
  1. **Frontend CDN / Edge Static Host:** Vercel or Cloudflare Pages / Netlify serving `front/dist/` behind custom HTTPS domain (`https://claimit.example` + `www.`).
     - *Host note:* `front/public/_headers` + `_redirects` automatically configure CSP headers + `VITE_API_URL` `connect-src` injection + SPA routing on Netlify / Cloudflare Pages; on **Vercel split-origin**, update `front/vercel.json`'s `connect-src` with your final `https://api.<domain>` origin (or proxy `/api/*` via Vercel same-origin rewrite).
  2. **Backend Node Service:** Render / Railway / Fly.io (Node `20+` LTS or `24`, `npm start`, health check `/api/health`, readiness `/api/ready`, `TRUST_PROXY` tuned to exact proxy hops/CIDRs, minimum 1–2 GB RAM/512 MB+ container, static outbound IP if restricting Atlas IP access).
     - *Scaling note:* In-memory `rateLimit.middleware.js` (`Map`) is optimal for a single backend instance; scaling to multiple backend replicas later will benefit from a shared Redis rate-limit store.
  3. **Database:** MongoDB Atlas Replica Set (`mongodb+srv://...`, Mumbai `ap-south-1` / co-located region with backend, automated backups enabled, least-privilege app DB user, `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true`).
  4. **Email Relay:** Brevo custom domain SMTP relay over TLS/STARTTLS port `587` with `SPF`, `DKIM`, and `DMARC` DNS records.

---

## 11. Final Verification & Test Results Summary

All checks below ran directly in `E:\ClaimIt AG` after the final code/template changes:

- **`npm audit`:** `back` = **0 vulnerabilities**, `front` = **0 vulnerabilities**.
- **Frontend (`E:\ClaimIt AG\front`):**
  - `npm run lint`: **PASS** (`0` errors, `0` warnings)
  - `npm run build`: **PASS** (`2.43 s`, `dist/_headers` + `dist/_redirects` verified)
  - `authHelpers.test.mjs`: **14 passed, 0 failed**
  - `mobileApiAndAuth.test.mjs`: **13 passed, 0 failed**
  - `schemeRecommendations.test.mjs`: **13 passed, 0 failed**
  - `notificationHelpers.test.mjs`: **5 passed, 0 failed**
  - **Frontend Unit Total:** **`45 passed, 0 failed`**
- **Backend (`E:\ClaimIt AG\back`, full `npm test` — 21/21 suites, Exit Code `0`):** **`327 passed, 0 failed`**
  - `eligibility.test.js`: 62 passed, 0 failed
  - `claim.test.js`: 19 passed, 0 failed
  - `notification.test.js`: 16 passed, 0 failed
  - `ai.test.js`: 18 passed, 0 failed
  - `ai.chat.test.js`: 19 passed, 0 failed
  - `schemeIntegration.test.js`: 12 passed, 0 failed
  - `googleAuth.test.js`: 29 passed, 0 failed
  - `passwordReset.test.js`: 16 passed, 0 failed
  - `mobileCorsAndHealth.test.js`: 7 passed, 0 failed
  - `securityAndIntegrity.test.js`: 8 passed, 0 failed
  - `otpAndAccountDelete.test.js`: 13 passed, 0 failed
  - `emailBrandingAndDeliverability.test.js`: 7 passed, 0 failed
  - `authRateLimit.test.js`: 15 passed, 0 failed
  - `proxyIpRateLimit.test.js`: 12 passed, 0 failed
  - `jwtRevocation.test.js`: 9 passed, 0 failed
  - `securityHeadersAndCsp.test.js`: 11 passed, 0 failed
  - `regexAndMalformedInput.test.js`: 13 passed, 0 failed
  - `productionErrorHandling.test.js`: **16 passed, 0 failed** *(includes SEC-07 `.env` / child-`cwd` isolation & Test 25 `dotenv` loading verification; see `docs/qa/SEC07_ENV_ISOLATION_INVESTIGATION_REPORT.md`)*
  - `phase07AuditFixes.test.js`: 13 passed, 0 failed
  - `phase08Performance.test.js`: 6 passed, 0 failed
  - `phase09ProductionReadiness.test.js`: **6 passed, 0 failed**

---

## 12. Manual Owner Checklist Summary, Blockers & Final Verdict

- **Outstanding External Blockers (See `PHASE_09_MANUAL_OWNER_CHECKLIST.md` Items 1–16):** MongoDB Atlas cluster/user/IP allowlist, `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true` verification on Atlas, final domain DNS & TLS certificates, Google OAuth Web origins & published consent screen, domain-authenticated SMTP relay + SPF/DKIM/DMARC, server-side `GEMINI_API_KEY`, hosting setup (`TRUST_PROXY`, `CLIENT_URL`, `VITE_API_URL`), and live post-deploy acceptance + Lighthouse checks.
- **Residual Architectural Limits:** In-memory `Map` rate limiting fits single-instance deployments (Redis needed if horizontally scaled across multiple replicas); MongoDB unanchored `$regex` search on `/api/schemes` assumes catalog `< 2,000` schemes; plain HTTP LAN origins cannot run Google OAuth by Google GIS security policy.
- **Final Verdict:** **`CODE-LEVEL PRODUCTION READINESS COMPLETE`** — ClaimIt's codebase, builds, templates, security controls, and automated tests (`372 passed, 0 failed`) are ready for production deployment **once the owner completes the 16 external configuration & live verification steps** in `docs/production-readiness/PHASE_09_MANUAL_OWNER_CHECKLIST.md`. Full live production readiness requires staging/production execution with real credentials and domain.
