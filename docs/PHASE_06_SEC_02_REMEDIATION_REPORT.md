# ClaimIt — Phase 06 Security Vulnerability Remediation Report
## SEC-02: Authentication Rate Limiting Implementation

**Date:** 2026-12-22  
**Remediation Scope:** Exclusively `SEC-02` (`docs/qa/CLAIMIT_FULL_SECURITY_AUDIT.md`)  
**Workspace:** `E:\ClaimIt AG`

---

## 1. Original Vulnerability & Root Cause
- **Original Vulnerability (`SEC-02` — Medium):** `POST /api/auth/login`, `POST /api/auth/google`, `POST /api/auth/google/login`, `POST /api/auth/google/register`, `GET`/`POST /api/auth/verify-email`, and `POST /api/auth/resend-verification` lacked Express rate-limiting middleware, and `POST /api/auth/verify-otp` only enforced an IP-wide counter (`15` per 15 min) without a dedicated per-account throttle.
- **Root Cause:** Rate limiters in `back/src/routes/auth.routes.js` were selectively added earlier for `/register`, `/verify-otp`, `/resend-otp`, `/forgot-password`, and `/reset-password`, leaving password login, Google OAuth, and email verification endpoints unthrottled. Additionally, naive `Number(env || default)` parsing in `rateLimit.middleware.js` / `auth.routes.js` risked silent bypass if an env variable was configured to `0`, negative, or non-numeric, and the previous Map cleanup only swept when `buckets.size > 500` without a bounded `maxEntries` cap.

---

## 2. Endpoints Protected & Rate-Limit Configuration

All windows default to **15 minutes (`900000` ms)** and support safe environment-variable overrides (invalid/non-positive values automatically fall back to secure defaults via `parsePositiveInt()`):

| Endpoint | Limiter(s) *(Order)* | Window | Max Requests | Keying Strategy | Error Response |
| --- | --- | --- | --- | --- | --- |
| `POST /api/auth/login` | `loginIpLimiter` -> `loginAccountLimiter` | 15 min (`LOGIN_RATE_LIMIT_WINDOW_MS`) | **25** per `ip` -> **10** per `(ip, email)` | `ip:<ip>` then `ip:<ip>:email:<email>` | HTTP `429`, `code: "RATE_LIMITED"`, `Retry-After` |
| `POST /api/auth/google/login` | `googleLoginLimiter` | 15 min (`GOOGLE_AUTH_RATE_LIMIT_WINDOW_MS`) | **20** per `ip` | `ip:<ip>` | HTTP `429`, `code: "RATE_LIMITED"` |
| `POST /api/auth/google/register` | `googleRegisterLimiter` | 15 min (`GOOGLE_AUTH_RATE_LIMIT_WINDOW_MS`) | **10** per `ip` | `ip:<ip>` | HTTP `429`, `code: "RATE_LIMITED"` |
| `POST /api/auth/google` | `googleGenericRateLimiter` | 15 min (`GOOGLE_AUTH_RATE_LIMIT_WINDOW_MS`) | Routes `mode === "login"` -> **20**; otherwise -> **10** | Shared `googleLoginLimiter` / `googleRegisterLimiter` | HTTP `429`, `code: "RATE_LIMITED"` |
| `POST /api/auth/register` | `registerLimiter` | 15 min (`OTP_RATE_LIMIT_WINDOW_MS`) | **15** per `ip` | `ip:<ip>` | HTTP `429`, `code: "RATE_LIMITED"` |
| `POST /api/auth/verify-otp` | `otpVerifyLimiter` -> `otpVerifyAccountLimiter` | 15 min (`OTP_RATE_LIMIT_WINDOW_MS`) | **15** per `ip` -> **10** per `(ip, email)` | `ip:<ip>` then `ip:<ip>:email:<email>` | HTTP `429`, `code: "RATE_LIMITED"` |
| `POST /api/auth/resend-otp` | `otpResendLimiter` | 15 min (`OTP_RATE_LIMIT_WINDOW_MS`) | **5** per `ip` | `ip:<ip>` (plus 60s email cooldown) | HTTP `429`, `code: "RATE_LIMITED"` |
| `GET`/`POST /api/auth/verify-email` | `emailVerifyLimiter` | 15 min (`EMAIL_VERIFY_LIMIT_WINDOW_MS`) | **15** per `ip` | `ip:<ip>` | HTTP `429`, `code: "RATE_LIMITED"` |
| `POST /api/auth/resend-verification` | `resendVerificationLimiter` *(after `authMiddleware`)* | 15 min (`EMAIL_VERIFY_LIMIT_WINDOW_MS`) | **5** per user | `user:<_id>` | HTTP `429`, `code: "RATE_LIMITED"` |
| `POST /api/auth/forgot-password` | `forgotPasswordLimiter` | 15 min (`PASSWORD_RESET_WINDOW_MS`) | **5** per `ip` | `ip:<ip>` | HTTP `429`, `code: "RATE_LIMITED"` |
| `POST /api/auth/reset-password` | `resetPasswordLimiter` | 15 min (`PASSWORD_RESET_WINDOW_MS`) | **10** per `ip` | `ip:<ip>` | HTTP `429`, `code: "RATE_LIMITED"` |

*(Standard rate-limit response headers added on every response: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, plus `Retry-After` on `429`.)*

---

## 3. Middleware, Storage & Proxy/IP Assumptions

### Middleware Implementation & Bounded Cleanup
- [rateLimit.middleware.js](file:///e:/ClaimIt%20AG/back/src/middlewares/rateLimit.middleware.js): Tightened `parsePositiveInt(value, fallback)` to require `typeof value === "number" || typeof value === "string"`, reject blank/whitespace strings, and require `Number.isInteger(num) && num > 0 ? num : fallback`. This fixes the fractional-input edge case where the prior `Math.floor()` logic converted `0.5 -> 0` or `1.5 -> 1` instead of falling back to the configured default; `0`, negative numbers, `NaN`, `Infinity`, non-numeric strings, and booleans all safely fall back as well. Added customizable `keyGenerator(req)` defaulting to `defaultKeyGenerator` (`user:<id>` or `ip:<req.ip>`), `X-RateLimit-Reset` header, and preserved existing `code: "RATE_LIMITED"` JSON shape (`{ success: false, code: "RATE_LIMITED", message, retryAfterSeconds }`) for full compatibility with existing tests and `front/src/lib/api.js`.
- **Bounded O(1) Incremental Cleanup & Map Growth Guard:** Replaced the `buckets.size > 500` full scan with:
  1. Monotonic tail re-insertion whenever expired buckets reset (`buckets.delete(key)` before re-insertion) so oldest `resetAt` entries always remain at the `Map` head.
  2. Bounded head-first sweep (`cleanupExpired(now, safeBatchSize)`, default `32` entries per request) that removes stale entries reliably even at low bucket counts without ever deleting active entries (`entry.resetAt > now`) or scanning the full Map on every request.
  3. Hard capacity bound `maxEntries` (default `RATE_LIMIT_MAX_BUCKETS=5000`) reserving a shared `"__overflow__"` fallback slot when active keys fill the Map—preventing uncontrolled memory growth from unique-email floods without evicting active throttled buckets.
- **IP-First Ordering (`auth.routes.js`):** Mounted `loginIpLimiter` before `loginAccountLimiter` and `otpVerifyLimiter` before `otpVerifyAccountLimiter` so single-IP random-email floods are blocked (`429`) before allocating per-`(ip, email)` buckets.
- **No Permanent Account Lockout:** Time-window counters automatically reset after `windowMs`, and per-account login/OTP brute-force limits key on `ip + email` so an attacker from another IP cannot permanently lock out a legitimate citizen's account.

### Storage Strategy & Known Limitations
- **Current Storage:** Each limiter maintains an in-process fixed-window `Map` (`buckets`) bounded by `maxEntries` (`5000` default) with incremental expired-entry cleanup (`cleanupBatchSize=32`). No Redis or external dependency was introduced, matching the single-instance deployment architecture.
- **Limitation:** In-memory buckets reset on server restarts and are not shared across multiple horizontal backend replicas.

### Proxy / IP Handling (Deployment-Dependent vs Implemented)
- **Implemented:** Limiters strictly read `req.ip || req.socket?.remoteAddress || "unknown"` and do **not** trust spoofable `X-Forwarded-For` headers directly.
- **Out of Scope (`SEC-03`):** Express `app.set("trust proxy", ...)` remains unmodified in `app.js` per strict SEC-02 scoping. **Production deployment note:** Behind a reverse proxy (Render/Nginx/Cloudflare), IP-based rate-limit accuracy depends on configuring `trust proxy` properly in the planned `SEC-03` task so `req.ip` reflects the true client IP rather than the proxy address.

---

## 4. Files Modified / Created
- [rateLimit.middleware.js](file:///e:/ClaimIt%20AG/back/src/middlewares/rateLimit.middleware.js) — Added `parsePositiveInt()`, `keyGenerator`, `X-RateLimit-Reset`, bounded `cleanupExpired()`, `maxEntries`/`"__overflow__"` cap, `_getConfig()`, and `_getStatsForTesting()`.
- [auth.routes.js](file:///e:/ClaimIt%20AG/back/src/routes/auth.routes.js) — Applied dedicated limiters across `/login`, `/google`, `/google/login`, `/google/register`, `/verify-otp`, `/verify-email`, and `/resend-verification` alongside `/register`, `/resend-otp`, `/forgot-password`, and `/reset-password`; ordered IP ceiling limiters before per-`(ip, email)` limiters; exposed `_rateLimitersForTesting.resetAll()`.
- [.env.example](file:///e:/ClaimIt%20AG/back/.env.example) — Documented optional auth rate-limit & `RATE_LIMIT_MAX_BUCKETS` overrides (actual `.env` untouched).
- [authRateLimit.test.js](file:///e:/ClaimIt%20AG/back/src/scripts/authRateLimit.test.js) — Dedicated unit & HTTP integration suite for SEC-02 including Map cleanup and bounded growth checks.
- [package.json](file:///e:/ClaimIt%20AG/back/package.json) — Added `"test:auth-ratelimit"` script and appended `authRateLimit.test.js` to `"test"`.

---

## 5. Automated Test Results (Executed After Final Edit)

All **4** required commands executed cleanly (`cd back`) against local MongoDB (`127.0.0.1:27017`) with mocked Google claims and mocked SMTP transport — zero failures:
- `npm run test:auth-ratelimit`: **8 passed, 0 failed**
- `npm run test:google`: **23 passed, 0 failed**
- `npm run test:otp-delete`: **13 passed, 0 failed**
- `npm test` (all **13** backend test suites): **227 passed, 0 failed** (Exit Code `0`)

Breakdown:
- `authRateLimit.test.js` (**SEC-02**): **8 passed, 0 failed**
  - `U1`: `parsePositiveInt` accepts valid integers (`1`, `100`, `"5000"`, `"20"`) and safely falls back on `0`, `-1`, `"-5"`, `0.5`, `1.5`, `"0.5"`, `"1.5"`, `NaN`, `Infinity`, `-Infinity`, `""`, `"   "`, `"abc"`, `null`, `undefined`, and `true`; verifies `createRateLimiter` falls back to defaults (`windowMs: 60000`, `maxRequests: 12`, `maxEntries: 5000`, `cleanupBatchSize: 32`) when given fractional options
  - `U2`: Rate limiter enforces cap, sets `X-RateLimit-*` / `Retry-After` headers, returns `429 RATE_LIMITED`, and resets cleanly after `windowMs`
  - `U3 & U4`: Expired entries (`< 500` total) are reliably cleaned while active buckets remain intact and still enforce `429`
  - `U5`: Flooding 40 unique email addresses stays capped at `maxEntries` (`<= 5`) without evicting active victim buckets
  - `1 & 2`: Normal password login succeeds; 11th request for `(ip, email)` returns `429 RATE_LIMITED` while other emails remain permitted up to IP cap
  - `2b & 12`: IP-wide login spray ceiling blocks requests past 25 with `429`, caps `loginAccountLimiter` Map growth at 25, and keeps `/api/health` & `/api/schemes` working
  - `3 & 4`: Google Login (20/15m across `/google/login` & `/google` `mode: "login"`) and Google Registration (10/15m across `/google/register` & `/google` `mode: "register"`) enforce separate buckets without issuing JWTs on `429`
  - `5, 6, 7, 8, 9 & 10`: Distinct limits verified for `/register` (15), `/verify-otp` (15 per IP / 10 per email+IP), `/resend-otp` (5), `/forgot-password` (5), `/reset-password` (10), `/verify-email` (15), and `/resend-verification` (5 per user)
- `googleAuth.test.js` (**Part 1 + SEC-01**): **23 passed, 0 failed**
- `otpAndAccountDelete.test.js`: **13 passed, 0 failed**
- `passwordReset.test.js`: **16 passed, 0 failed**
- `securityAndIntegrity.test.js`: **8 passed, 0 failed**
- Remaining 8 suites (`eligibility` 62, `claim` 19, `notification` 16, `ai` 18, `ai.chat` 19, `schemeIntegration` 12, `mobileCorsAndHealth` 6, `emailBrandingAndDeliverability` 7): **all passed (0 failed)**.

*(No frontend files were modified in SEC-02.)*

---

## 6. Manual Testing Instructions (In `ClaimIt Test`)
1. **Password Login Burst:** Send 10 failed `POST /api/auth/login` requests for one email; verify the 11th returns HTTP `429` with `code: "RATE_LIMITED"` and `Retry-After` header, while a valid login for a different email on the same IP still works (until 25 total/IP).
2. **Google Auth Limits:** Verify `POST /api/auth/google/register` rejects after 10 attempts (`429`) and `POST /api/auth/google/login` rejects after 20 attempts (`429`) with no JWT returned.
3. **Recovery After Window:** Wait `LOGIN_RATE_LIMIT_WINDOW_MS` (or temporarily set `LOGIN_RATE_LIMIT_WINDOW_MS=5000` in `.env` during manual test) and confirm legitimate login succeeds again immediately after the window resets.
