# ClaimIt — Phase 05: Complete Security Audit (`CLAIMIT_FULL_SECURITY_AUDIT.md`)

**Audit Date:** 2026-12-21  
**Auditor Role:** Application Security & Full-Stack Penetration Testing Audit  
**Mode:** **STRICTLY READ-ONLY** (Zero source code, schema, dependency, configuration, or database modifications performed)  
**Target Scope:** `E:\ClaimIt AG` (`back/`, `front/`, configuration templates, dependency lockfiles, existing QA/test suites)

---

## Section 1 — Executive Summary

ClaimIt demonstrates **strong foundational defensive engineering** across most core security boundaries—most notably fail-closed JWT session validation with `tokenVersion` & `passwordChangedAt` revocation checks, cryptographic HMAC-SHA-256 OTP hashing with attempt limits and cooldowns, atomic MongoDB transaction cascade account deletion with fresh Google ID-token re-authentication, strict backend ownership (IDOR) checks across Claims/Notifications/AI Conversations, and XSS-safe React rendering with zero `dangerouslySetInnerHTML` usage.

However, this deep pre-production audit identified **1 High-severity confirmed vulnerability** (Google OAuth account pre-hijacking via unverified local account password survival), **6 Medium-severity confirmed issues**, **5 Low-severity confirmed weaknesses**, and **2 Potential / Environment-Dependent risks** that **must be addressed before production launch**:

- **Highest Confirmed Risk (`SEC-01` — High):** An attacker can pre-register any victim's Gmail address (`emailVerified: false`, `registrationOtpPending: true`) with an attacker-chosen password; when the victim later signs in with Google, `linkOrCreateGoogleUser()` verifies the email and sets `authProvider = "both"` **without clearing the unverified pre-seeded password**, granting the attacker full account takeover via `POST /api/auth/login`.
- **Key Medium Risks:** Missing brute-force rate limiting on `POST /api/auth/login` and `/api/auth/google` (`SEC-02`); unset Express `trust proxy` causing shared global IP rate-limit buckets behind reverse proxies (`SEC-03`); stateless 7-day JWTs without server-side logout revocation (`SEC-04`); missing `Content-Security-Policy` and static-host framing/clickjacking headers (`SEC-05`); unescaped `occupation` regex (ReDoS/500) and `Object.keys(req.body)` TypeError crash (`SEC-06`); missing production catch-all JSON error handler and startup secret assertions (`SEC-07`).
- **Final Security Assessment:** **HIGH RISK — Major vulnerabilities require remediation** before moving to production.

---

## Section 2 — Audit Methodology

### Tools & Inspection Methods Used
- **Static Source Tracing:** Full end-to-end trace across every Express route (`back/src/routes/`), middleware (`auth.middleware.js`, `rateLimit.middleware.js`, `user.validation.js`), controller (`auth`, `user`, `claim`, `savedScheme`, `notification`, `scheme`, `eligibility`, `contact`, `ai*`), service (`eligibility`, `notification`, `scheduler`, `email`, `googleAuth`, `ai/*`, `schemeQuality`), Mongoose model (`User`, `Scheme`, `SavedScheme`, `Claim`, `Notification`, `EmailDelivery`, `SchedulerLock`, `Conversation`, `ChatMessage`), and React frontend (`AuthContext`, `ProtectedRoute`, `api.js`, `googleAuth.js`, all auth/dashboard/AI pages, Vite/HTML configs).
- **Automated Read-Only Checks:**
  - `npm audit --omit=dev --json` and `npm audit --json` in both `back/` and `front/`.
  - Targeted static sink/pattern scans across `front/src/` (`dangerouslySetInnerHTML`, `innerHTML`, `eval`, `localStorage`/`sessionStorage`, `href={`, `VITE_`, `console.`) and `back/src/` (`new RegExp`, `$where`, `$regex`, `process.env`, `console.`).

### Testing Limitations & Unverifiable Areas
- **No Live `.env` / Production Credentials:** `back/.env` and `front/.env` do not exist in this workspace, preventing verification of live `JWT_SECRET`, `OTP_HASH_SECRET`, `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE`, `CLIENT_URL`, `ALLOWED_ORIGINS`, Google Cloud Console authorized origins, Gmail SMTP credentials, Gemini API keys, or live MongoDB Atlas network/TLS ACLs.
- **No External Probing:** Per audit rules, zero live emails, OTPs, Gemini requests, Google OAuth live popups, or destructive/DoS payloads were fired against external systems.

---

## Section 3 — Project Security Architecture

| Layer | Implementation Summary | Key Trust Boundaries |
| --- | --- | --- |
| **Authentication** | JWT (`jsonwebtoken` 7d) + `bcrypt` (cost 10) + Google Identity Services (`OAuth2Client.verifyIdToken`) + 6-digit HMAC-SHA-256 OTP (`OTP_HASH_SECRET`) + 256-bit SHA-256 reset tokens | `protect` middleware validates signature, ObjectId, `tokenVersion`, `passwordChangedAt`, and `registrationOtpPending` fail-closed against MongoDB (`503` on DB outage) |
| **Authorization** | Per-controller ownership checks (`String(doc.user) === String(req.user._id)`); admin-only closed-scheme check via `authorizeAdminIncludeClosed` | All private endpoints (`/users`, `/claims`, `/saved-schemes`, `/notifications`, `/eligibility`, `/ai/chat`, `/ai/conversations`) require `protect` |
| **Database** | Mongoose 9 (`User`, `Scheme`, `SavedScheme`, `Claim`, `Notification`, `EmailDelivery`, `SchedulerLock`, `Conversation`, `ChatMessage`) | Compound unique indexes prevent duplicate claims, saved schemes, and notification/email deliveries; `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE` enforces ACID cascade deletion on replica sets |
| **API / Network** | Express 5 (`app.use(express.json())`), origin-allowlist CORS (`credentials: true`), per-endpoint `rateLimit.middleware.js`, security headers in `app.js` | Stateless `Authorization: Bearer` headers (no auth cookies); `16kb`/`8kb` body limits on AI & Contact routes |
| **External & AI** | Google `OAuth2Client`, Nodemailer SMTP (`EMAIL_PROVIDER`), Google Gemini REST API (`ai.provider.js`) | Deterministic eligibility/ranking always overrides AI; URL allowlisting & secret redaction applied |
| **Frontend** | React 18 + Vite 8 + React Router 7; tokens in `localStorage` (Remember Me/Google) or `sessionStorage`; `ProtectedRoute` handles `loading`/`error`/`redirect` safely | Zero `dangerouslySetInnerHTML`; external links use `rel="noopener noreferrer"` |
| **Background Jobs** | `node-cron` started in `server.js` (`08:00`/`09:30` IST + 2m retry sweep) coordinated via `SchedulerLock` | In-process only; no external cron HTTP trigger |

---

## Section 4 — Vulnerability Summary

| Severity | Confirmed | Potential |
| --- | ---: | ---: |
| **Critical** | 0 | 0 |
| **High** | 1 | 1 |
| **Medium** | 6 | 1 |
| **Low** | 5 | 0 |
| **Informational** | 1 | 0 |
| **Total** | **13** | **2** |

*(Environment-specific live infrastructure and external service controls outside the repository—MongoDB Atlas cluster topology/ACLs, live runtime environment variables, Google Cloud Console OAuth allowlists, and live Gmail SMTP / Gemini key scoping—could not be verified locally and are catalogued across **4 Not Verifiable domains** in Section 17.)*

---

## Section 5 — Detailed Security Findings

### `SEC-01` — Google OAuth Account Pre-Hijacking via Preserved Pre-Seeded Local Password
- **Severity:** **HIGH** (CVSS 4.0 Base Estimate: `8.1` — `CVSS:4.0/AV:N/AC:L/AT:P/PR:N/UI:A/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N`)
- **Confidence Level:** **CONFIRMED**
- **OWASP Mapping:** OWASP Top 10 A07:2025 (Authentication Failures) · OWASP API2:2023 (Broken Authentication) · CWE-287 / CWE-306
- **Affected File & Function:** `back/src/controllers/auth.controller.js` (`registerUser` lines 290–303; `linkOrCreateGoogleUser` lines 759–786; `loginUser` lines 670–714)
- **Technical Explanation & Root Cause:** When an attacker registers via `POST /api/auth/register` using a victim's email address and an attacker-supplied password, ClaimIt stores a pending user document (`emailVerified: false`, `registrationOtpPending: true`, `password: <attacker_bcrypt_hash>`). If the victim never enters the OTP and subsequently signs in via Google OAuth (`POST /api/auth/google`), `linkOrCreateGoogleUser()` locates the existing document by `email` (line 759), marks `emailVerified = true` and `registrationOtpPending = false` (lines 773–774), and sets `user.authProvider = user.password ? "both" : "google"` (line 772) **while preserving the attacker's unverified `password` hash** (same pattern on concurrent-race path lines 813–826).
- **Realistic Attack Scenario:**
  1. Attacker calls `POST /api/auth/register` with `email: "target@gmail.com"` and `password: "AttackerPass123"`. Target ignores the unsolicited OTP email.
  2. Victim later creates/accesses ClaimIt via **Continue with Google** using `target@gmail.com`. ClaimIt links `googleId` and marks the account verified, keeping `AttackerPass123` active (`authProvider: "both"`).
  3. Attacker logs into `POST /api/auth/login` with `AttackerPass123` and gains full access to the victim's account.
- **Security Impact:** Complete account takeover of newly Google-onboarded users (unauthorized access to personal eligibility profile, Aadhaar-related checklist progress, saved schemes, AI conversations, notifications, and even password-verified permanent account deletion).
- **Evidence:** `auth.controller.js:771-775` clears `registrationOtpHash`/`registrationOtpPending` and sets `emailVerified = true` without inspecting whether the pre-existing record was actually verified (`user.emailVerified === true && !user.registrationOtpPending`).
- **Safe Validation Basis:** Confirmed via static trace across lines 278–303, 759–786, 813–826, and 688–714.
- **Recommended Remediation:** Inside `linkOrCreateGoogleUser()`, if the matched existing account was unverified or OTP-pending (`!user.emailVerified || user.registrationOtpPending === true`), explicitly **unset/clear `user.password`**, set `user.authProvider = "google"`, and increment `tokenVersion`. Also notify verified local users when Google Sign-In is newly linked to their account.

---

### `SEC-02` — Missing Rate Limiting on Login and Google Authentication Endpoints
- **Severity:** **MEDIUM** (CVSS 4.0: `6.9` — `CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:L/VI:N/VA:L/SC:N/SI:N/SA:N`)
- **Confidence Level:** **CONFIRMED**
- **OWASP Mapping:** OWASP Top 10 A07:2025 · OWASP API4:2023 (Unrestricted Resource Consumption) & API2:2023 · CWE-307
- **Affected File & Route:** `back/src/routes/auth.routes.js` (lines 62–63); `back/src/controllers/auth.controller.js` (`loginUser` lines 653–728, `googleAuth` lines 834–870)
- **Technical Explanation & Root Cause:** `/register`, `/verify-otp`, `/resend-otp`, `/forgot-password`, and `/reset-password` all enforce `createRateLimiter(...)`, whereas `POST /api/auth/login` and `POST /api/auth/google` have zero rate-limiting middleware and no per-account failed-login backoff or lockout.
- **Realistic Attack Scenario:** Automated attackers can run high-rate password spraying or credential-stuffing attacks against `POST /api/auth/login` (also forcing high-CPU `bcrypt` operations per request), or hammer `POST /api/auth/google` to exhaust Google OAuth verification throughput.
- **Security Impact:** Elevated risk of weak-password compromise via brute force and CPU exhaustion (`bcrypt` DoS amplification).
- **Evidence:** `auth.routes.js:62`: `router.post("/login", loginUser);` and line `63`: `router.post("/google", googleAuth);`.
- **Safe Validation Basis:** Confirmed directly in `auth.routes.js` and `loginUser` handler.
- **Recommended Remediation:** Add IP + normalized-email dual-key rate limiting (e.g., max 10 failed attempts per 15 min per `(ip, email)` plus strict IP threshold) on `/api/auth/login`, and IP rate limiting on `/api/auth/google`.

---

### `SEC-03` — Reverse-Proxy IP Blindness (`trust proxy` Unset) & Per-Process In-Memory Rate Limiting
- **Severity:** **MEDIUM** (CVSS 4.0: `5.3` — `CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:N/VI:N/VA:L/SC:N/SI:N/SA:N`)
- **Confidence Level:** **CONFIRMED**
- **OWASP Mapping:** OWASP Top 10 A02:2025 (Security Misconfiguration) · OWASP API4:2023 · CWE-770
- **Affected Files:** `back/src/app.js` (missing `trust proxy`), `back/src/middlewares/rateLimit.middleware.js` (lines 6–31), `back/src/routes/auth.routes.js`, `back/src/routes/contact.routes.js`
- **Technical Explanation & Root Cause:** `app.js` never calls `app.set("trust proxy", 1)`. When deployed behind any reverse proxy (Render, Railway, Cloudflare, Nginx), Express resolves `req.ip` to the proxy's local/internal IP for **every user**. Because `createRateLimiter` keys unauthenticated routes (`/register`, `/verify-otp`, `/resend-otp`, `/forgot-password`, `/reset-password`, `/contact`) by `ip:${req.ip}`, every global visitor shares **one single bucket**. Furthermore, the `Map` store resets on restarts and does not share state across multiple instances.
- **Realistic Attack Scenario:** One attacker sends 5 requests to `POST /api/auth/forgot-password` or `POST /api/contact`, exhausting the shared `127.0.0.1` bucket (`maxRequests = 5`) and blocking password resets and support messages for **all** ClaimIt users globally for 15 minutes.
- **Security Impact:** Trivial global Denial-of-Service across unauthenticated auth/contact endpoints; bypassable rate limits across multi-instance restarts.
- **Evidence:** `app.js` contains zero `trust proxy` configuration; `rateLimit.middleware.js:23` uses `` `ip:${req.ip || req.socket?.remoteAddress || "unknown"}` `` with `const buckets = new Map()` (`line 6`).
- **Recommended Remediation:** Configure `app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS || 1))` when `NODE_ENV === "production"`, key auth limiters by normalized `email` + client IP where applicable, and migrate rate-limit counters to a shared store (Redis/MongoDB TTL) if scaling beyond one instance.

---

### `SEC-04` — Lack of Server-Side JWT Revocation on Logout & Browser Storage Token Exposure
- **Severity:** **MEDIUM** (CVSS 4.0: `5.4` — `CVSS:4.0/AV:N/AC:H/AT:P/PR:L/UI:N/VC:H/VI:L/VA:N/SC:N/SI:N/SA:N`)
- **Confidence Level:** **CONFIRMED**
- **OWASP Mapping:** OWASP Top 10 A07:2025 · OWASP API2:2023 · CWE-613 & CWE-922
- **Affected Files:** `front/src/context/AuthContext.jsx` (lines 39–47, 231–233), `front/src/lib/authHelpers.js` (lines 27–46), `back/src/controllers/auth.controller.js` (`signAuthToken` lines 27–35), `back/src/routes/auth.routes.js`
- **Technical Explanation & Root Cause:** ClaimIt issues 7-day (`expiresIn: "7d"`) bearer JWTs stored in `localStorage` (default for Google Sign-In and "Remember Me") or `sessionStorage`. There is **no `/api/auth/logout` endpoint**; clicking Logout on the frontend (`AuthContext.logout()`) only removes the token from browser storage while leaving the JWT cryptographically active on the backend for up to 7 days.
- **Realistic Attack Scenario:** If a JWT is captured from browser storage (e.g., via a future XSS flaw, browser extension, or physical access to a shared computer before logout), the token remains valid even after the user clicks Logout until a password reset occurs or 7 days elapse.
- **Security Impact:** Prolonged post-logout session hijacking window (up to 7 days).
- **Evidence:** `auth.routes.js` defines no logout route; `AuthContext.jsx:231` calls `clearSession()` locally without any API call; `auth.controller.js:32` sets `expiresIn: "7d"`.
- **Recommended Remediation:** Implement `POST /api/auth/logout` (protected by `protect`) that increments `User.tokenVersion` (`$inc: { tokenVersion: 1 }`) so logging out immediately invalidates the active JWT server-side. Consider shortening bearer JWT TTL (or migrating to `HttpOnly; Secure; SameSite=Lax` refresh cookies + short-lived access tokens).

---

### `SEC-05` — Missing `Content-Security-Policy` (CSP) & Missing Frontend Static Host Security Headers
- **Severity:** **MEDIUM** (CVSS 4.0: `5.3` — `CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:R/VC:L/VI:L/VA:N/SC:N/SI:N/SA:N`)
- **Confidence Level:** **CONFIRMED**
- **OWASP Mapping:** OWASP Top 10 A02:2025 (Security Misconfiguration) · CWE-693 / CWE-1021
- **Affected Files:** `back/src/app.js` (lines 8–17), `front/index.html` (lines 27–46), `front/` (no `vercel.json` / `_headers` / static server header config)
- **Technical Explanation & Root Cause:**
  1. `app.js` omits `Content-Security-Policy` entirely.
  2. When the React SPA is deployed to static hosting (Vercel, Netlify, Cloudflare Pages), frontend HTML responses are served independently of Express (`back/src/app.js`) and therefore lack `X-Frame-Options: DENY` / `CSP frame-ancestors 'none'`, `X-Content-Type-Options`, and `Referrer-Policy` unless configured in the static host manifest.
  3. `front/index.html:27-39` executes an inline theme script, blocking a strict nonce/hash `script-src 'self'` CSP unless hashed/externalized.
- **Security Impact:** Leaves frontend UI pages exposed to clickjacking/UI redressing if deployed on static hosts without platform headers, and removes defense-in-depth script-execution containment (`localStorage` JWTs would be directly readable by any injected script).
- **Evidence:** `app.js:8-17` sets `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and `HSTS`, omitting CSP; `front/` root contains zero header config files (`vercel.json` / `netlify.toml` / `_headers`).
- **Recommended Remediation:** Add a strict `Content-Security-Policy` on backend & frontend hosting config (e.g., `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `script-src 'self' https://accounts.google.com/gsi/client` + SHA-256 hash for theme-init script, `frame-src https://accounts.google.com`), alongside `X-Frame-Options: DENY` and `X-Content-Type-Options: nosniff` on the static frontend host.

---

### `SEC-06` — Unescaped Regex Injection / ReDoS (`GET /api/schemes?occupation=`) & Unhandled Non-Object `req.body` Crash (`PUT /api/users/me`)
- **Severity:** **MEDIUM** (CVSS 4.0: `5.3` — `CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:N/VI:N/VA:L/SC:N/SI:N/SA:N`)
- **Confidence Level:** **CONFIRMED**
- **OWASP Mapping:** OWASP Top 10 A05:2025 (Injection) & A06:2025 · OWASP API8:2023 · CWE-1333 / CWE-20
- **Affected Files & Lines:** `back/src/controllers/scheme.controller.js` (`getAllSchemes` line 340); `back/src/validations/user.validation.js` (`validateUserProfile` line 22)
- **Technical Explanation & Root Cause:**
  1. In `scheme.controller.js:305-340`, `req.query.occupation` is split on commas and expanded strings are passed unescaped directly into `new RegExp('^' + occ + '$', 'i')` (line 340) and sent to MongoDB `$in`. Malformed regex characters (e.g. `occupation=[`) throw an uncaught `SyntaxError` inside `new RegExp` returning 500, while nested quantifiers (`(a+)+$`) allow catastrophic regex evaluation in MongoDB. (In contrast, `search` on line 229 properly escapes metacharacters.)
  2. In `user.validation.js:22`, `const receivedFields = Object.keys(req.body);` executes before validating that `req.body` is a non-null plain object. Sending `PUT /api/users/me` with an empty body (`req.body === undefined`), `null`, or JSON array throws an uncaught synchronous `TypeError`.
- **Security Impact:** Unauthenticated availability disruption (`500` errors / MongoDB regex CPU exhaustion via public `GET /api/schemes?occupation=...`) and unhandled `500` exception on malformed profile updates.
- **Evidence:** `scheme.controller.js:340`: `` const occupationRegexes = [...expandedOccupations].map(occ => new RegExp(`^${occ}$`, 'i')); ``; `user.validation.js:22`: `const receivedFields = Object.keys(req.body);`.
- **Recommended Remediation:** Escape `occ` with `.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")` and cap query item count/length in `getAllSchemes`. Guard `if (!req.body || typeof req.body !== "object" || Array.isArray(req.body))` with `400` at the top of `validateUserProfile`.

---

### `SEC-07` — Missing Production Catch-All Error Handler & Startup Secret / Transaction Assertions
- **Severity:** **MEDIUM** (CVSS 4.0: `5.1` — `CVSS:4.0/AV:N/AC:H/AT:P/PR:N/UI:N/VC:L/VI:N/VA:L/SC:N/SI:N/SA:N`)
- **Confidence Level:** **CONFIRMED**
- **OWASP Mapping:** OWASP Top 10 A02:2025 (Security Misconfiguration) · OWASP API8:2023 · CWE-209 & CWE-1188
- **Affected Files & Lines:** `back/src/app.js` (lines 89–108); `back/src/server.js` (lines 10–17)
- **Technical Explanation & Root Cause:**
  1. `app.js` ends with an error middleware that handles only CORS (`403`) and `entity.parse.failed` (`400`), calling `next(err)` for all other unhandled errors—falling back to Express's default error handler. If `NODE_ENV` is accidentally unset or `"development"`, Express prints full stack traces in responses; even in production it sends plain-text `"Internal Server Error"` rather than uniform ClaimIt JSON.
  2. `server.js` never validates at startup that `JWT_SECRET` (minimum >= 32 chars), `OTP_HASH_SECRET` (>= 16–32 chars), and (in production) `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true` are present.
- **Security Impact:** Potential stack-trace/path disclosure on unhandled middleware/controller exceptions if `NODE_ENV !== "production"`, and silent startup in misconfigured production deployments.
- **Evidence:** `app.js:89-108` delegates unhandled `err` via `return next(err);`; `server.js:10-17` performs zero env validation before `app.listen()`.
- **Recommended Remediation:** Add a terminal 4-argument Express error handler in `app.js` returning clean `{ success: false, message: "Internal Server Error" }` without stack traces; validate critical env secrets (`JWT_SECRET`, `OTP_HASH_SECRET`, `MONGO_URI`) and log/enforce `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true` in production at startup.

---

### `SEC-08` — Account Enumeration Leaks (`loginUser` / `registerUser`) & HTTP `GET` State-Mutating Email Verification
- **Severity:** **LOW** (CVSS 4.0: `3.7` — `CVSS:4.0/AV:N/AC:H/AT:N/PR:N/UI:N/VC:L/VI:N/VA:N/SC:N/SI:N/SA:N`)
- **Confidence Level:** **CONFIRMED**
- **OWASP Mapping:** OWASP Top 10 A07:2025 · OWASP API2:2023 · CWE-204 & CWE-352
- **Affected Files & Lines:** `back/src/controllers/auth.controller.js` (`registerUser` lines 239–267; `loginUser` lines 680–685; `verifyEmail` lines 872–913); `back/src/routes/auth.routes.js` (line 64)
- **Technical Explanation & Root Cause:**
  1. `loginUser` returns `"This account uses Google Sign-In..."` (`401`) only when a matching Google-only user exists, whereas unknown emails return `"Invalid email or password."` (`401`), revealing registered Google emails. `registerUser` also returns distinct `409 "User already exists"` / `429 OTP_COOLDOWN` responses.
  2. `GET /api/auth/verify-email?token=...` mutates database state (`emailVerified = true`) on a `GET` request. Enterprise security mail scanners or browser prefetchers hitting email URLs can consume verification tokens before the user views the page. (`POST /api/auth/verify-email` is already supported on line 65.)
- **Recommended Remediation:** Keep `/verify-email` frontend as a route that extracts `?token=` and submits via `POST /api/auth/verify-email`, deprecating the state-mutating `GET /api/auth/verify-email` handler. Unify `loginUser`'s Google-only error or require generic login error messaging if strict anti-enumeration is desired.

---

### `SEC-09` — Unbounded String/Array Profile Fields & Over-Permissive Access to Internal Quality Metrics
- **Severity:** **LOW** (CVSS 4.0: `3.5`)
- **Confidence Level:** **CONFIRMED**
- **OWASP Mapping:** OWASP API1:2023 / API3:2023 & API4:2023 · CWE-20 & CWE-200
- **Affected Files & Lines:** `back/src/validations/user.validation.js` (lines 96–162); `back/src/routes/scheme.routes.js` (line 11); `back/src/controllers/scheme.controller.js` (lines 604–618)
- **Technical Explanation & Root Cause:**
  1. `user.validation.js` enforces types on `fullName`, `occupation`, `mobile`, `language`, and `interestedCategories`, but imposes no maximum string lengths or array-length caps (only global Express `100kb` JSON ceiling).
  2. `GET /api/schemes/quality-summary` uses `protect` (any logged-in citizen) rather than admin authorization (`authorizeAdminIncludeClosed`), returning internal dataset audit data (`quarantinedReviewCount`, missing official links/documents lists from `schemes.review.json`).
- **Recommended Remediation:** Enforce conservative length caps in `user.validation.js` (e.g., strings <= 120 chars, `interestedCategories` <= 25 items) and restrict `/api/schemes/quality-summary` via `authorizeAdminIncludeClosed`.

---

### `SEC-10` — Case-Sensitive Linux Module Path Bug (`savedScheme.model`) & Unpinned JWT Verification Algorithms
- **Severity:** **LOW** (CVSS 4.0: `3.1`)
- **Confidence Level:** **CONFIRMED**
- **OWASP Mapping:** OWASP Top 10 A02:2025 & A07:2025 · CWE-347
- **Affected Files & Lines:** `back/src/controllers/savedScheme.controller.js` (line 2); `back/src/middlewares/auth.middleware.js` (line 26); `back/src/controllers/scheme.controller.js` (line 69)
- **Technical Explanation & Root Cause:**
  1. `savedScheme.controller.js:2` imports `require("../models/savedScheme.model")` (lowercase `s`) while the file on disk is `SavedScheme.model.js` (uppercase `S`). Works on Windows NTFS, crashes on Linux production hosts (`MODULE_NOT_FOUND`).
  2. `jwt.verify(token, process.env.JWT_SECRET)` omits `{ algorithms: ["HS256"] }` (mitigated today by `jsonwebtoken@9` using an HMAC string secret, but best practice is explicit algorithm pinning).
- **Recommended Remediation:** Change import to `../models/SavedScheme.model` and pass `{ algorithms: ["HS256"] }` to `jwt.verify` / `{ algorithm: "HS256" }` to `jwt.sign`.

---

### `SEC-11` — Missing Injection Screening in `discoverSchemesWithAi` & External AI Telemetry Considerations
- **Severity:** **LOW** (CVSS 4.0: `3.1`)
- **Confidence Level:** **CONFIRMED**
- **OWASP Mapping:** OWASP LLM Top 10 (LLM01 Prompt Injection, LLM02 Data Disclosure) · OWASP API10:2023
- **Affected Files & Lines:** `back/src/services/ai/ai.schemeDiscovery.service.js` (lines 768–815); `back/src/services/ai/ai.promptTemplates.js` (lines 103, 144); `back/src/services/ai/ai.provider.js` (lines 153, 424)
- **Technical Explanation & Root Cause:** Unlike `ai.chat.service.js` (which runs `detectPromptInjection()` and wraps `<untrusted_user_message>` delimiters), `discoverSchemesWithAi()` interpolates `query` into `User query: "${query}"` without injection screening or delimiters. Because output is JSON-schema constrained, `schemeId` values are allowlisted against real MongoDB IDs, and deterministic rules compute eligibility, attackers cannot bypass eligibility or exfiltrate secrets—but crafted queries can still trigger wasted Gemini tokens or manipulated narrative summaries. Additionally, `ai.provider.js` sends `GEMINI_API_KEY` via URL `?key=` query string (standard REST pattern; properly redacted in logs by `redactSecrets`, though HTTP header `x-goog-api-key` avoids URL logging at upstream proxies).
- **Recommended Remediation:** Apply `detectPromptInjection` + `<untrusted_user_query>` XML delimiting in `discoverSchemesWithAi()` and migrate `GEMINI_API_KEY` transmission in `ai.provider.js` from `?key=` query params to the `x-goog-api-key` header.

---

### `SEC-12` — Dev-Only Dependency Vulnerabilities (`nodemon` → `minimatch`) & Vite Dev `allowedHosts: true`
- **Severity:** **LOW** (CVSS 4.0: `2.6`)
- **Confidence Level:** **CONFIRMED**
- **OWASP Mapping:** OWASP Top 10 A03:2025 (Software Supply Chain Failures) & A02:2025 · CWE-1333 / CWE-350
- **Affected Files:** `back/package.json` (`nodemon: ^3.1.14`), `front/vite.config.js` (line 31)
- **Technical Explanation & Root Cause:** `npm audit --omit=dev` confirms **0 production vulnerabilities** in both `back` and `front`, and `npm audit` confirms **0 frontend vulnerabilities** overall. However, `back` reports 2 moderate vulnerabilities strictly in dev dependency `nodemon` via `minimatch` (`7.0.0 - 11.0.7`). Additionally, `front/vite.config.js:31` configures `server: { host: true, allowedHosts: true }`, disabling DNS-rebinding protection for Vite's local dev server.
- **Recommended Remediation:** Keep `nodemon` restricted to `devDependencies` (never shipped in production `--omit=dev`) and evaluate updating when non-breaking upstream patch releases land; restrict Vite `allowedHosts` in development to localhost/explicit LAN hosts unless tunneling.

---

### `SEC-13` — Scheduled Cron / Gmail SMTP Architectural Resilience Gaps (Informational Hardening)
- **Severity:** **INFORMATIONAL**
- **Confidence Level:** **CONFIRMED**
- **Affected Files:** `back/src/services/scheduler.service.js`, `back/src/services/email.service.js`
- **Technical Explanation:** In-process `node-cron` stops if free-tier cloud servers sleep past `08:00` IST (zero external `CRON_SECRET`-protected trigger endpoint exists yet). Free Gmail SMTP is domain-reputation-constrained and quota-limited (~500 emails/day). Note that CRLF header sanitization (`sanitizeHeaderText`) and HTML escaping (`escapeHtml`) are cleanly implemented.

---

### `SEC-14` — Potential Production CORS Misconfiguration Risk (Environment-Dependent)
- **Severity:** **MEDIUM** (CVSS 4.0: `5.0` if misconfigured)
- **Confidence Level:** **POTENTIAL** *(live `.env` not present in workspace)*
- **Affected Files:** `back/src/app.js` (lines 23–76)
- **Technical Explanation:** In source code, `app.js` correctly restricts production CORS to `CLIENT_URL` and `ALLOWED_ORIGINS` (disabling LAN fallback when `NODE_ENV === "production"` and returning `403` for unknown origins). Requests without an `Origin` header (`!origin`) are permitted so health checks/non-browser clients succeed—this is safe from CSRF because **no authentication cookies are used**. However, if production deployment leaves `NODE_ENV !== "production"` or includes wildcards/staging URLs in `ALLOWED_ORIGINS`, origin restrictions weaken.

---

### `SEC-15` — Potential Non-Atomic Account Deletion If `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE` Is Unset in Production
- **Severity:** **HIGH** (if omitted on standalone/misconfigured DB; **Low/Mitigated** when set to `true` on Atlas)
- **Confidence Level:** **POTENTIAL** *(live `.env` not present in workspace)*
- **Affected Files:** `back/src/controllers/user.controller.js` (lines 327–445), `back/.env.example` (line 38)
- **Technical Explanation:** `deleteUserCascadeAtomic` runs a genuine ACID MongoDB transaction (`session.withTransaction`) across all 7 user collections when connected to a replica set, and throws `503 TRANSACTION_REQUIRED` when `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE === "true"`. However, if production forgets `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true` *and* runs against a topology where `hello.setName` is false/unavailable, it falls back to non-atomic snapshot-compensated sequential deletion (`mode: "compensated"`). Because `.env` is absent here, live production enforcement is **NOT VERIFIABLE**.

---

## Section 6 — Authentication Security Results

| Control Area | Implementation Status & Security Verdict | Details & Evidence |
| --- | --- | --- |
| **Password Hashing** | **STRONG** | `bcrypt` cost factor `10`, max length `128`, requires >= 8 chars + letter + number (`auth.controller.js:146-157, 270, 1103`) |
| **Registration & OTP** | **STRONG (One Pre-Hijack Edge Case — `SEC-01`)** | 6-digit CSPRNG (`crypto.randomInt`), HMAC-SHA-256 `v2:${salt}:${hmac}` keyed by `OTP_HASH_SECRET` (>= 16 chars, fail-closed `503`), `timingSafeEqual`, 10m expiry, 60s resend cooldown, max 5 wrong attempts before 429 lockout, previous OTP invalidated on resend, OTP cleared atomically on use (`auth.controller.js:52-111, 361-651`). Pending OTP users are blocked at login (`403`) & `protect` (`403`). |
| **Login & JWT** | **NEEDS HARDENING (`SEC-02`, `SEC-04`, `SEC-08`, `SEC-10`)** | Fail-closed `protect` middleware verifies JWT signature, ObjectId validity, integer `tokenVersion`, `passwordChangedAt`, and MongoDB availability (`503` on outage). Missing login rate limit (`SEC-02`), missing server logout revocation (`SEC-04`), Google-only 401 email enumeration (`SEC-08`), unpinned JWT algorithm (`SEC-10`). |
| **Google OAuth** | **HIGH RISK ON LINKING (`SEC-01`) / TOKEN CHECK STRONG** | `googleAuth.service.js` verifies ID token signature, `aud === GOOGLE_CLIENT_ID`, `iss`, `exp`, `sub`, and `email_verified === true` on backend (`OAuth2Client.verifyIdToken`). Existing linked `googleId` mismatch returns `409`. **Gap:** linking onto an unverified OTP-pending local account preserves attacker password (`SEC-01`). |
| **Password Reset** | **STRONG** | `crypto.randomBytes(32)` stored as SHA-256 hash (`15m` TTL), atomic single-use `$unset` + `$inc: { tokenVersion: 1 }` + `passwordChangedAt`, generic 200 anti-enumeration response, rate-limited (5 / 15m forgot, 10 / 15m reset). |
| **Account Deletion** | **STRONG (Verify Prod Env — `SEC-15`)** | Requires `"DELETE"` + `bcrypt` password or fresh verified Google ID token matching `googleId` & `email` (`403 GOOGLE_ACCOUNT_MISMATCH`); cascades all 7 collections (`Claim`, `SavedScheme`, `Notification`, `EmailDelivery`, `ChatMessage`, `Conversation`, `User`); rate-limited (5 / 15m). |

---

## Section 7 — Authorization and IDOR Results

Every protected route and resource controller was traced for backend ownership enforcement:

| Resource & Endpoints | Auth Middleware | Backend Ownership / IDOR Enforcement | Verdict |
| --- | --- | --- | --- |
| **Profile & Preferences** (`/users/me`, `/users/preferences`) | `protect` | Queries scoped strictly to `req.user._id`; `validateUserProfile` rejects disallowed fields (`400`) preventing mass assignment (`role`, `emailVerified`, `tokenVersion`, `googleId`). *Crash bug if `req.body` is null/non-object (`SEC-06`).* | **PASS (with `SEC-06`)** |
| **Saved Schemes** (`/saved-schemes`, `/saved-schemes/:schemeId`) | `protect` | Queries filter `{ user: req.user._id }` (`savedScheme.controller.js`). ObjectIds validated. *Case bug in import (`SEC-10`).* | **PASS (with `SEC-10`)** |
| **Claims & Documents** (`/claims/*`) | `protect` | `findOwnedClaim` checks `isValidObjectId` (`400`) and `String(claim.user) !== String(userId)` (`403`) across `getClaimById`, `updateClaimStatus`, `updateApplicationId`, `updateDocumentStatus`, `updateClaimNotes`, `getClaimTimeline`, `deleteClaim` (`claim.controller.js:73-108`). | **PASS** |
| **Notifications** (`/notifications/*`) | `protect` | List/unread/mark-all/clear-read filter `{ user: req.user._id }`; single `markAsRead` & `deleteNotification` check `String(notification.user) !== String(userId)` (`403`) (`notification.controller.js:122, 225`). | **PASS** |
| **Eligibility** (`/eligibility`) | `protect` | `getEligibleSchemes(req.user._id)` reads only authenticated user's profile (`eligibility.controller.js:7`). | **PASS** |
| **AI Chat & History** (`/ai/*`) | `protect` (except `/ai/status`) | `findOwnedConversation` enforces `String(conversation.user) !== String(userId)` (`403`) on `GET`/`PATCH`/`DELETE` `/conversations/:id` and `POST /chat` (`ai.conversation.controller.js` / `ai.conversation.service.js:5-26`); `ai.cache.js` keys include `user._id`. | **PASS** |
| **Admin / Quality Routes** (`/schemes`) | Conditional | `getAllSchemes?includeClosed=true` enforces `authorizeAdminIncludeClosed` (timing-safe `ADMIN_API_KEY` or verified admin JWT/`ADMIN_EMAILS`/`ADMIN_USER_IDS` with `tokenVersion` check). **`/schemes/quality-summary` lacks admin check (`SEC-09`).** | **PARTIAL (`SEC-09`)** |

---

## Section 8 — API Security Results

- **HTTP Methods & Body Parsing:** Express 5 `express.json()` enforces default `100kb` payload limit globally, with tighter `16kb`/`8kb` caps on `/contact` and `/ai/*`. Malformed JSON returns clean `400 INVALID_JSON` (`app.js:96-106`).
- **Missing Method Hygiene:** `GET /api/auth/verify-email` mutates DB state (`SEC-08`).
- **Injection & Validation:** `search`, `ai.retrieval`, and `ai.schemeDiscovery` properly escape regex metacharacters (`escapeRegex`) and guard `mongoose.isValidObjectId`; **gap on `GET /api/schemes?occupation=` (`SEC-06`)** and `validateUserProfile` null-body/length caps (`SEC-06`, `SEC-09`).
- **Rate Limiting:** Present on OTP/reset/contact/delete/AI routes, **missing on `/auth/login` & `/auth/google` (`SEC-02`)**, and shared-IP flawed behind reverse proxies (`SEC-03`).
- **Mass Assignment:** Blocked across `User` (`allowedFields` whitelist in `user.validation.js`) and `Claim`/`Conversation`/`Notification` (controllers destructure explicit typed fields; never spread `req.body` into Mongoose `.create()`/`.updateOne()`).

---

## Section 9 — Database Security Results

- **NoSQL Operator Injection:** Checked all `.find()`, `.findOne()`, `.updateOne()`, `.deleteMany()` queries. Controllers normalize inputs to `String` (`typeof === "string"`), validate `mongoose.isValidObjectId`, and never pass raw `req.body` or `$where` into queries (`securityAndIntegrity.test.js` #4 verifies `$ne` payload rejection on `/auth/login`).
- **Sensitive Field Selection:** Secret/OTP/reset hashes in `User.model.js` use `select: false` (`registrationOtpHash`, `registrationOtpExpiresAt`, `registrationOtpAttempts`, `registrationOtpLastSentAt`, `emailVerificationTokenHash`, `emailVerificationExpiresAt`, `passwordResetTokenHash`, `passwordResetExpiresAt`, `passwordChangedAt`). `getMyProfile`, `updateMyProfile`, and `serializeAuthUser` strip `password` and token fields before returning JSON.
- **Unique Indexes & Races:** Unique indexes exist on `User.email`, `User.googleId` (sparse), `SavedScheme(user, scheme)`, `Claim(user, scheme)`, `Notification(user, dedupeKey)`, `EmailDelivery(user, dedupeKey)`, `SchedulerLock.jobName`, and `ChatMessage(user, conversation, clientMessageId, role)`. Concurrent Google signups and retries handle `11000` cleanly.
- **Cascade Deletion & Referential Integrity:** `deleteUserCascadeAtomic` deletes all 7 user-owned collections (`Claim`, `SavedScheme`, `Notification`, `EmailDelivery`, `ChatMessage`, `Conversation`, `User`); production must enforce `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true` (`SEC-15`).

---

## Section 10 — Frontend Security Results

- **XSS Prevention:** **STRONG.** Exhaustive scan of `front/src/` found **0 `dangerouslySetInnerHTML`**, **0 `eval`/`Function`/`document.write`**, and **0 unsafe `innerHTML`** usages (the only `innerHTML` occurrence is `host.innerHTML = ""` clearing a dedicated Google Identity Services DOM container in `SocialLoginButton.jsx:95`). External `href={...}` attributes come strictly from DB/API scheme fields or verified `mailto:`/`#` targets and use `rel="noopener noreferrer"`.
- **Token Storage & Session Sync:** JWT stored in `localStorage` (`claimit_token`) when Remember Me or Google login is used, or `sessionStorage` otherwise (`authHelpers.js`). Protected routes do not leak data during loading (`ProtectedRoute.jsx`) and re-validate against `/users/me` on boot/refresh. Risk noted on `localStorage` XSS exposure + lack of backend logout revocation (`SEC-04`) and missing CSP (`SEC-05`).
- **Client Secrets & Env Exposure:** Only `VITE_API_URL` and `VITE_GOOGLE_CLIENT_ID` (public OAuth Web Client ID) exist in `front/.env.example` / `front/src/`. Zero backend secrets (`JWT_SECRET`, `GEMINI_API_KEY`, `SMTP_PASS`, `MONGO_URI`) appear anywhere in `front/`.
- **Error Handling & Console Hygiene:** `api.js` masks generic `500`s cleanly (`buildUserFriendlyHttpMessage`), handles mobile LAN origins safely without mixed-content HTTP fallbacks on HTTPS origins, and `front/src` contains zero sensitive `console.log` statements.

---

## Section 11 — External Integrations and AI Security

- **Google OAuth (`googleAuth.service.js`, `googleAuth.js`):** Backend verifies token signature/issuer/audience/expiry/`email_verified` via Google's official `google-auth-library`; frontend checks non-localhost HTTP origins cleanly without bypassing security checks. Only linking onto unverified pending accounts requires fixing (`SEC-01`).
- **Gemini AI (`ai.provider.js`, `ai.chat.service.js`, `ai.schemeDiscovery.service.js`):**
  - Strictly enforces an approved free-tier allowlist (`APPROVED_FREE_TIER_MODELS`), blocks Pro/Ultra/Gemma tiers, enforces `15s` request timeouts, rate-limits per user (`12/min`), caches per-user/profile fingerprint, validates AI JSON schemas, rejects AI-invented URLs (`validateChatAiOutput` lines 452–464) and AI-invented scheme IDs, and falls back to deterministic evaluation (`eligibility.service.js` always authoritative).
  - Gap: `discoverSchemesWithAi` omits `detectPromptInjection` & XML delimiter wrapping (`SEC-11`).
- **Email / SMTP (`email.service.js`, `emailTemplates.js`):** All template inputs pass through `escapeHtml`, headers pass through CRLF-stripping `sanitizeHeaderText`, recipient updates are validated, and transactional emails never include raw OTPs in preheaders or leak SMTP secrets.

---

## Section 12 — Infrastructure and Configuration Security

- **Security Headers:** Express sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, disables `x-powered-by`, and sets `HSTS` on HTTPS. Missing CSP (`SEC-05`), `trust proxy` (`SEC-03`), and frontend static hosting header config (`SEC-05`).
- **CORS:** Allowlist-based (`CLIENT_URL`, `ALLOWED_ORIGINS`) with dev LAN restriction gated behind `NODE_ENV !== "production"`; `SEC-14` notes production `.env` verification needed.
- **CSRF:** State-changing APIs require explicit `Authorization: Bearer <JWT>` headers (not browser-ambient cookies), rendering traditional CSRF non-applicable except state-mutating `GET /api/auth/verify-email` (`SEC-08`).
- **SSRF:** Backend performs outbound HTTP calls **only** to hardcoded `https://generativelanguage.googleapis.com/v1beta/...` (`ai.provider.js`) and Google JWKS via `google-auth-library`. No endpoint accepts arbitrary user URLs for server-side fetching (**SSRF: NOT APPLICABLE**).
- **File Uploads:** ClaimIt stores **only** document checklist status strings (`Not Prepared` / `Ready` / `Submitted`) in `Claim.documents[]`—zero multipart upload endpoints (`multer` etc.) or file storage/download routes exist (**File Upload Attack Surface: NOT APPLICABLE**).
- **`.gitignore` & Secrets Hygiene:** Both `back/.gitignore` and `front/.gitignore` ignore `.env`, `.env.*` (except `!.env.example`), logs, `node_modules`, and `dist/`. Confirmed `.env` does not exist in `back/`.
- **Background Scheduler:** `scheduler.service.js` runs `node-cron` internally with `SchedulerLock` distributed locking (`findOneAndUpdate`); no external unauthenticated trigger route exists.

---

## Section 13 — Dependency Security

Executed non-destructive `npm audit --omit=dev --json` and `npm audit --json` on 2026-12-21:

| Scope | Critical | High | Moderate | Low | Total | Finding Classification |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `back/` (Production, `--omit=dev`) | 0 | 0 | 0 | 0 | **0** | Clean |
| `back/` (All incl. devDeps) | 0 | 0 | 2 | 0 | **2** | **Confirmed Dev-Only (`SEC-12`):** `nodemon` -> `minimatch` (`7.0.0 - 11.0.7`) |
| `front/` (Production, `--omit=dev`) | 0 | 0 | 0 | 0 | **0** | Clean |
| `front/` (All incl. devDeps) | 0 | 0 | 0 | 0 | **0** | Clean |

Package scripts in both `back/package.json` and `front/package.json` contain standard dev/test/build/seed scripts only—no suspicious `preinstall`/`postinstall` hooks.

---

## Section 14 — OWASP Mapping

| OWASP Category | Mapped Finding IDs | Summary |
| --- | --- | --- |
| **OWASP A07:2025 / API2:2023 — Authentication Failures** | `SEC-01`, `SEC-02`, `SEC-04`, `SEC-08` | Unverified pre-seeded password survives Google linking (`SEC-01`); unthrottled `/login` & `/google` (`SEC-02`); missing server logout revocation (`SEC-04`); Google-only enumeration (`SEC-08`) |
| **OWASP A02:2025 — Security Misconfiguration** | `SEC-03`, `SEC-05`, `SEC-07`, `SEC-10`, `SEC-14` | Missing `trust proxy` (`SEC-03`); missing CSP/static headers (`SEC-05`); missing catch-all JSON error handler & startup env check (`SEC-07`); Linux filename casing & unpinned JWT algo (`SEC-10`); env-dependent CORS (`SEC-14`) |
| **OWASP A05:2025 / API8:2023 — Injection & Validation** | `SEC-06`, `SEC-09` | Unescaped `occupation` regex (`SEC-06`); missing `req.body` object check (`SEC-06`); missing profile field length caps (`SEC-09`) |
| **OWASP A01:2025 / API1 & API3:2023 — Broken Access Control / Data Exposure** | `SEC-09` | `/schemes/quality-summary` accessible to non-admin users (`SEC-09`) |
| **OWASP A04:2025 / API4:2023 — Insecure Design / Resource Consumption** | `SEC-02`, `SEC-03`, `SEC-09`, `SEC-15` | Missing login limiter (`SEC-02`), proxy bucket collision (`SEC-03`), potential non-atomic delete fallback (`SEC-15`) |
| **OWASP A03:2025 — Software Supply Chain Failures** | `SEC-12` | Dev-only `nodemon` transitive `minimatch` advisory |
| **OWASP LLM01 / LLM02 & API10:2023** | `SEC-11` | AI discovery missing prompt-injection screening & `?key=` query param transport |

---

## Section 15 — Security Strengths

1. **Fail-Closed Database-Backed Auth Middleware (`auth.middleware.js`):** Verifies JWT, checks `mongoose.connection.readyState === 1` (`503` on outage), rejects missing/deleted users (`401`), enforces `registrationOtpPending` gating (`403`), and validates both integer `tokenVersion` and `passwordChangedAt`.
2. **Strong Keyed OTP & Reset Cryptography (`auth.controller.js`):** CSPRNG `crypto.randomInt` 6-digit OTPs stored as salted HMAC-SHA-256 (`OTP_HASH_SECRET`) with `timingSafeEqual`, max 5 attempts, 60s cooldown, rollback on SMTP failure, and 256-bit SHA-256 reset tokens atomically `$unset` on first use.
3. **Strong Backend IDOR Isolation (`claim`, `notification`, `ai.conversation`, `savedScheme`):** Explicit owner matching (`403`) on single-resource reads/updates/deletes and `user: req.user._id` scoping on collections.
4. **Fresh Google Re-Auth & Transaction-Aware Account Deletion (`user.controller.js`):** Google-only deletion enforces fresh `verifyGoogleCredential` ID-token signature/issuer/audience/expiry + `googleId`/`email` match (`403` on mismatch), cascades across all 7 user collections inside MongoDB transactions on replica sets, and supports `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true`.
5. **Deterministic AI Guardrails (`ai.*`):** Authoritative rule engine overrides LLM outputs, URLs and scheme IDs are allowlisted against MongoDB, API keys are redacted from error logs, and `react` JSX renders cleanly with zero XSS sinks.

---

## Section 16 — Prioritized Remediation Roadmap (For Phase 06)

### Immediate High-Priority Fixes
1. **`[SEC-01]` Fix Unverified Local Account Takeover on Google Sign-In:** In `linkOrCreateGoogleUser()` (`auth.controller.js`), if `!user.emailVerified || user.registrationOtpPending === true`, clear `user.password = undefined`, force `user.authProvider = "google"`, and bump `tokenVersion`. Add a dedicated regression test covering attacker pre-registration → victim Google login → attacker login rejected (`401`).

### High / Medium Priority Fixes (Pre-Production Mandatory)
2. **`[SEC-02]` Rate-Limit `/api/auth/login` and `/api/auth/google`:** Apply dual `(ip, email)` + IP rate limiters (`auth.routes.js`).
3. **`[SEC-03]` Configure `trust proxy` & Production Rate Limiting:** Set `app.set("trust proxy", 1)` behind reverse proxies (`app.js`), and key auth rate limiters on both IP and target email where appropriate.
4. **`[SEC-04]` Implement Server-Side Logout (`POST /api/auth/logout`):** Increment `User.tokenVersion` on explicit logout and invoke from `AuthContext.logout()`.
5. **`[SEC-06]` Fix `occupation` Regex Escaping & `user.validation.js` Object Guard:** Call `escapeRegex(occ)` in `scheme.controller.js:340`; guard `!req.body || typeof req.body !== "object" || Array.isArray(req.body)` in `user.validation.js:22`.
6. **`[SEC-05]` Add CSP & Frontend Static Host Security Headers:** Add `Content-Security-Policy` (`frame-ancestors 'none'`, `accounts.google.com` allowlists, theme script hash) in Express and frontend hosting config (`vercel.json` / server headers).
7. **`[SEC-07]` Add Terminal JSON Error Middleware & Startup Config Validator:** Ensure unhandled errors never leak stack traces (`app.js`), validate `JWT_SECRET`/`OTP_HASH_SECRET` at boot, and verify `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true` in production (`SEC-15`).

### Low Priority Hardening & Production Improvements
8. **`[SEC-10]`** Fix `require("../models/SavedScheme.model")` casing in `savedScheme.controller.js:2` (mandatory for Linux hosts!) and pin `algorithms: ["HS256"]` in `jwt.verify`/`jwt.sign`.
9. **`[SEC-08]`** Remove state mutation from `GET /api/auth/verify-email` (use `POST /api/auth/verify-email` from `VerifyEmail.jsx`) and normalize Google-only login error messaging if desired.
10. **`[SEC-09]`** Add string/array length limits in `user.validation.js` and restrict `/api/schemes/quality-summary` to admins (`authorizeAdminIncludeClosed`).
11. **`[SEC-11]`** Add `detectPromptInjection()` + delimiters to `discoverSchemesWithAi()` and send `GEMINI_API_KEY` via `x-goog-api-key` header.
12. **`[SEC-12 / SEC-13]`** Tighten `vite.config.js` `allowedHosts` when not tunneling, deploy with `npm ci --omit=dev`, and verify production env vars (`SEC-14`, `SEC-15`).

---

## Section 17 — Audit Limitations

The following controls reside outside the repository source tree and **could not be verified** during this read-only local audit:
- Live MongoDB Atlas cluster topology (Replica Set confirmation for ACID transactions under `SEC-15`), IP allowlists, and database RBAC user permissions.
- Live hosting platform runtime variables (`MONGO_URI`, `JWT_SECRET` entropy, `OTP_HASH_SECRET`, `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true`, `NODE_ENV=production`, `CLIENT_URL`, `ALLOWED_ORIGINS` under `SEC-14`).
- Google Cloud Console OAuth 2.0 Web Client authorized JavaScript origins and consent screen verification.
- Live Gmail SMTP App Password scoping, SPF/DKIM alignment on any future custom domain, and live Gemini API key referrer/IP restrictions.

---

## Section 18 — Final Security Assessment

**Verdict: `HIGH RISK — Major vulnerabilities require remediation`**

While ClaimIt's core crypto primitives, IDOR authorization checks, XSS hygiene, and Phase 03 deletions/OTP protections are well-engineered, **`SEC-01` (confirmed High-severity Google OAuth account pre-hijacking via unverified local passwords)** alongside **unthrottled `/login` (`SEC-02`)**, **unset `trust proxy` (`SEC-03`)**, **lack of server-side logout (`SEC-04`)**, **missing CSP/clickjacking headers (`SEC-05`)**, **`occupation` ReDoS / `user.validation.js` crash (`SEC-06`)**, and the **Linux import casing bug (`SEC-10`)** must be resolved in Phase 06 before production deployment.
