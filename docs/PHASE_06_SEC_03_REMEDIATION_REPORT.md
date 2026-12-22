# ClaimIt — Phase 06 Security Vulnerability Remediation Report
## SEC-03: Reverse-Proxy IP Handling & Rate-Limit Security

**Date:** 2026-12-22  
**Remediation Scope:** Exclusively `SEC-03` ([CLAIMIT_FULL_SECURITY_AUDIT.md](file:///e:/ClaimIt%20AG/docs/qa/CLAIMIT_FULL_SECURITY_AUDIT.md))  
**Workspace:** `E:\ClaimIt AG`  
**Status:** Code remediation, startup validation, and local automated tests complete; **final production closure remains deployment-dependent until `TRUST_PROXY` is configured to match your verified hosting proxy topology** (no live production proxy manifest exists in this repository).

---

## 1. Original Vulnerability

- **Finding:** `SEC-03` — Reverse-Proxy IP Blindness (`trust proxy` Unset) & Per-Process In-Memory Rate Limiting (Medium, CVSS `5.3`).
- **Audit Risk:** Without an explicit, validated Express `trust proxy` configuration behind reverse proxies (or if `trust proxy` is misconfigured as `true` or an unverified hop count):
  1. When unset (`false`) behind a reverse proxy, Express ignores forwarded headers and resolves `req.ip` to the proxy's internal socket IP for **every visitor**, collapsing all unauthenticated rate-limit buckets into a single shared bucket (trivial global DoS on `/api/auth/*` and `/api/contact`).
  2. Conversely, blindly enabling `app.set("trust proxy", true)` or assuming an unverified hop count allows attackers to spoof `X-Forwarded-For` headers (especially on direct requests or mismatched hop chains) to bypass IP-based authentication and contact rate limits.
  3. Reading `req.headers["x-forwarded-proto"]` manually in middleware bypassed Express's proxy-trust boundary for HSTS emission.

---

## 2. Root Cause

1. [app.js](file:///e:/ClaimIt%20AG/back/src/app.js) created the Express application without configuring `app.set("trust proxy", ...)` and checked `req.headers["x-forwarded-proto"] === "https"` directly alongside `req.secure`.
2. [rateLimit.middleware.js](file:///e:/ClaimIt%20AG/back/src/middlewares/rateLimit.middleware.js) (`defaultKeyGenerator`) and [auth.routes.js](file:///e:/ClaimIt%20AG/back/src/routes/auth.routes.js) (`getClientIpKey`) read `req.ip` directly without IP validation or IPv4-mapped IPv6 canonicalization (`::ffff:a.b.c.d` vs `a.b.c.d`). Under `proxy-addr`, if a trusted proxy forwards a malformed/non-IP `X-Forwarded-For` token, `req.ip` could become an unvalidated string, risking fake bucket key creation.
3. No verified production deployment manifest (`render.yaml`, `nginx.conf`, `Dockerfile`, etc.) exists in the repository, so hardcoding a fixed proxy count (e.g., `1`) would be an unverified infrastructure assumption.

---

## 3. Files Inspected & Modified

### Inspected (Read-Only Analysis)
- `docs/qa/CLAIMIT_FULL_SECURITY_AUDIT.md`
- `docs/PHASE_06_SEC_02_REMEDIATION_REPORT.md`
- `back/src/server.js`
- `back/src/routes/index.routes.js`
- `back/src/routes/contact.routes.js`
- `back/src/routes/user.routes.js`
- `back/src/routes/ai.routes.js`
- `back/src/scripts/authRateLimit.test.js`
- `back/src/scripts/mobileCorsAndHealth.test.js`
- `back/src/scripts/securityAndIntegrity.test.js`

### Created
- [proxy.config.js](file:///e:/ClaimIt%20AG/back/src/config/proxy.config.js) — Strict `TRUST_PROXY` parser, startup validator, and `configureTrustProxy(app)` helper.
- [proxyIpRateLimit.test.js](file:///e:/ClaimIt%20AG/back/src/scripts/proxyIpRateLimit.test.js) — Dedicated 7-part unit & HTTP integration security test suite for SEC-03.
- `docs/PHASE_06_SEC_03_REMEDIATION_REPORT.md` — This remediation report.

### Modified
- [app.js](file:///e:/ClaimIt%20AG/back/src/app.js) — Calls `configureTrustProxy(app)` at app initialization; updates HSTS check to rely strictly on `req.secure` (proxy-trust-gated); exports `configureTrustProxy` & `parseTrustProxyConfig` under `app._internal`.
- [rateLimit.middleware.js](file:///e:/ClaimIt%20AG/back/src/middlewares/rateLimit.middleware.js) — Adds `normalizeIpAddress()` and `resolveClientIp(req)` using Node's built-in `net.isIP`; routes `defaultKeyGenerator` through `resolveClientIp(req)`.
- [auth.routes.js](file:///e:/ClaimIt%20AG/back/src/routes/auth.routes.js) — Removes duplicated `getClientIpKey()` and delegates `ipAndNormalizedEmailKey()` to `resolveClientIp(req)`.
- [.env.example](file:///e:/ClaimIt%20AG/back/.env.example) — Documents `TRUST_PROXY=false` default and safe production override options (`back/.env` untouched).
- [package.json](file:///e:/ClaimIt%20AG/back/package.json) — Adds `"proxy-addr": "^2.0.8"` as a direct backend dependency (matching `express@5.2.1`), adds `"test:proxy-security"` script, and appends `proxyIpRateLimit.test.js` to `"test"`.
- [package-lock.json](file:///e:/ClaimIt%20AG/back/package-lock.json) — Updated lockfile root dependencies with `"proxy-addr": "^2.0.8"` (`node_modules/proxy-addr@2.0.8` deduped with `express@5.2.1`).

---

## 4. Exact Implementation Changes

1. **Startup-Validated Proxy Configuration ([proxy.config.js](file:///e:/ClaimIt%20AG/back/src/config/proxy.config.js)):**
   - Implemented `parseTrustProxyConfig(rawValue)` and `configureTrustProxy(app, rawValue = process.env.TRUST_PROXY)`:
     - **Default (`undefined`, `null`, `""`, `"false"`, `"off"`, `"none"`, `false`):** Returns `false` (fail-closed; ignores `X-Forwarded-For` on direct connections).
     - **Disallowed blanket values (`true`, `"true"`, `"*"`, `"all"`, `"yes"`, `"on"`, `0.0.0.0/0`, `::/0`, `0.0.0.0/0.0.0.0`):** Throws an explicit startup configuration error.
     - **Trusted IP/CIDR/Preset allowlist (recommended):** Supports comma-separated Express presets (`loopback`, `linklocal`, `uniquelocal`), IPv4/IPv6 addresses, and CIDR subnets, validating every token via `proxy-addr.compile([entry])`.
     - **Confirmed hop count:** Accepts strict positive integers `1..10` (`MAX_TRUSTED_PROXY_HOPS = 10`) ONLY when explicitly configured; rejects `0`, negative values, fractional numbers (`0.5`, `1.5`), `NaN`, `Infinity`, and counts `> 10`.
2. **Express Initialization & HSTS Guard ([app.js](file:///e:/ClaimIt%20AG/back/src/app.js)):**
   - Runs `configureTrustProxy(app)` immediately after `app.disable("x-powered-by")` and before CORS, body parsing, or route mounting.
   - Replaces `if (req.secure || req.headers["x-forwarded-proto"] === "https")` with `if (req.secure)` because Express 5's `req.protocol` / `req.secure` inspects `X-Forwarded-Proto` **only** when `trust(socket.remoteAddress, 0)` passes.
3. **Canonical Client IP Resolution ([rateLimit.middleware.js](file:///e:/ClaimIt%20AG/back/src/middlewares/rateLimit.middleware.js) & [auth.routes.js](file:///e:/ClaimIt%20AG/back/src/routes/auth.routes.js)):**
   - `normalizeIpAddress(rawIp)` strips IPv4-mapped IPv6 prefixes (`::ffff:127.0.0.1` -> `127.0.0.1`), validates via `net.isIP`, canonicalizes valid IPv6 addresses, and returns `""` for malformed/non-IP strings.
   - `resolveClientIp(req)` reads Express's trust-proxy-resolved `req.ip` when valid, and falls back to normalized `req.socket.remoteAddress` (never trusting malformed `X-Forwarded-For` strings) or `"unknown"`.
   - Shared across `defaultKeyGenerator` (used by `loginIpLimiter`, `googleLoginLimiter`, `googleRegisterLimiter`, `registerLimiter`, `otpVerifyLimiter`, `otpResendLimiter`, `emailVerifyLimiter`, `forgotPasswordLimiter`, `resetPasswordLimiter`, `contactLimiter`) and `ipAndNormalizedEmailKey` (`loginAccountLimiter`, `otpVerifyAccountLimiter`).

---

## 5. Express Trust-Proxy Configuration & Assumptions

- **Safe Default:** `TRUST_PROXY=false` (ignores all `X-Forwarded-For` and `X-Forwarded-Proto` headers). This avoids assuming an unverified proxy hop count when running locally or exposed directly.
- **No Blanket Trust:** `trust proxy: true` and `/0` wildcards are actively rejected at startup.
- **Deployment Assumption:** When deployed behind one or more reverse proxies (Nginx, AWS ALB/VPC, Cloudflare, Render, Railway), the operator **must** set `TRUST_PROXY` in `back/.env` (or platform environment settings) to match the actual proxy infrastructure—preferring explicit proxy presets/CIDRs (`loopback`, `uniquelocal`, CDN/LB IP ranges) so Express stops cleanly at the first untrusted hop regardless of intermediate proxy count, or using an integer hop count only when the provider guarantees an exact fixed hop count.

---

## 6. How Client IP Identification Now Works

1. Express receives a TCP connection (`req.socket.remoteAddress`).
2. `proxy-addr` evaluates the configured `trust proxy` predicate right-to-left:
   - **Untrusted peer (direct request or wrong `TRUST_PROXY`):** Express stops immediately (`i = 0`), ignoring `X-Forwarded-For` and `X-Forwarded-Proto`. `req.ip` equals `socket.remoteAddress`.
   - **Trusted proxy peer(s):** Express strips each trusted proxy hop from right to left and sets `req.ip` to the first untrusted address (the real client IP appended by the edge proxy), ignoring any forged left-hand client values (`X-Forwarded-For: <spoofed>, <real-client>`).
3. `resolveClientIp(req)` validates `req.ip` with `net.isIP`, canonicalizes IPv4-mapped IPv6/IPv6 forms, and falls back safely to `req.socket.remoteAddress` if a forwarded token is malformed.

---

## 7. How SEC-02 Rate Limiting Benefits

- **Anti-Spoofing Enforcement:** Attackers rotating `X-Forwarded-For` headers on direct connections—or rotating left-side `X-Forwarded-For` headers behind a properly configured proxy—remain pinned to their true client IP key (`ip:<client-ip>` and `ip:<client-ip>:email:<email>`), hitting HTTP `429 RATE_LIMITED` on schedule.
- **Per-User Isolation Behind Proxies:** When `TRUST_PROXY` matches the deployment proxy, legitimate users `203.0.113.30` and `203.0.113.31` receive separate rate-limit buckets instead of sharing one proxy IP bucket.
- **Malformed Header & Flood Resistance:** Malformed `X-Forwarded-For` payloads cannot mint distinct fake Map keys, while SEC-02's existing thresholds, windows, `Retry-After`, `X-RateLimit-*` headers, bounded `maxEntries` (`5000`), and incremental cleanup remain completely intact.

---

## 8. Security Tests Added (`proxyIpRateLimit.test.js`)

1. **Test 10 — Startup Config Validation:** Verifies safe defaults (`undefined`, `""`, `"false"`, `"off"`, `"none"` -> `false`), valid presets/CIDRs/hops (`loopback`, `loopback, uniquelocal`, `10.0.0.0/8, 172.16.0.0/12`, `127.0.0.1, ::1`, `"1"`, `2`), and rejection of `true`, `"true"`, `"*"`, `0`, `-1`, `0.5`, `1.5`, `11`, `NaN`, `Infinity`, `0.0.0.0/0`, `::/0`, invalid CIDRs, and empty list tokens.
2. **Tests 1, 2 & 6a — Direct / Untrusted Requests:** Verifies `TRUST_PROXY=false` and mismatched CIDR `10.0.0.0/8` ignore forged `X-Forwarded-For`, forged `X-Forwarded-Proto: https` (`req.secure === false`), and rotating spoofed IPs while triggering `429`.
3. **Tests 3 & 9 — Trusted Proxy & Client Isolation:** Verifies `loopback` extracts real client `203.0.113.10`, ignores rotating left-hand spoofed entries, blocks client 1 at limit (`429`), and preserves access for distinct IPv4 (`203.0.113.11`) and IPv6 (`2001:db8::1`) clients.
4. **Test 4 — Multi-Hop Proxies:** Verifies multi-hop CIDR chains (`loopback, 10.0.0.0/8, 172.16.0.0/12`) across variable hop depths (`172.16.0.5 -> 10.1.2.3` and single-hop `10.9.8.7`), plus confirmed hop-count mode (`"2"`).
5. **Test 5 — Malformed Forwarded Headers:** Verifies non-IPs (`garbage-ip-1`, `999.999.999.999`, `203.0.113.5:8080`, `<script>alert(1)</script>`) collapse safely to `127.0.0.1` in a single bucket (`429`), while valid proxy-appended IPs after client garbage (`garbage-client-header, 203.0.113.61`) still resolve cleanly.
6. **Tests 7a & 8 — ClaimIt `/auth/login` & `/contact` Under Spoofing:** Verifies rotating `X-Forwarded-For` headers cannot bypass SEC-02 `10`/15m login or `5`/15m contact limits on `app`, preserving `429`, `RATE_LIMITED`, `X-RateLimit-*`, `Retry-After`, and rejecting spoofed HSTS on `GET /api/health`.
7. **Test 7b — ClaimIt `/auth/forgot-password` Behind Trusted Proxy:** Verifies HSTS emits over trusted proxy HTTPS, Client A hits `429` despite rotating left-side `X-Forwarded-For`, and Client B (`203.0.113.31`) succeeds normally.

---

## 9. Automated Test Results (Executed After Final Edit)

Executed `npm test` in `E:\ClaimIt AG\back` against local MongoDB (`127.0.0.1:27017`) with mocked Google OAuth / mocked SMTP transport (`exit code 0`, **234 passed, 0 failed across all 14 suites**):

| Suite | Passed | Failed | Notes |
| --- | ---: | ---: | --- |
| `proxyIpRateLimit.test.js` (`test:proxy-security`) | **7** | **0** | New SEC-03 unit & HTTP integration suite |
| `authRateLimit.test.js` (`test:auth-ratelimit`) | **8** | **0** | SEC-02 regression |
| `googleAuth.test.js` (`test:google`) | **23** | **0** | Mocked Google credential verification |
| `otpAndAccountDelete.test.js` (`test:otp-delete`) | **13** | **0** | Standalone mongod fallback noted in logs |
| `passwordReset.test.js` (`test:password-reset`) | **16** | **0** | Mocked SMTP |
| `mobileCorsAndHealth.test.js` | **6** | **0** | CORS & `/api/health` |
| `securityAndIntegrity.test.js` (`test:security`) | **8** | **0** | Validation, security headers, contact API |
| `emailBrandingAndDeliverability.test.js` (`test:email-branding`) | **7** | **0** | Mocked SMTP transport |
| `eligibility.test.js` (`test:eligibility`) | **62** | **0** | Core eligibility rules |
| `claim.test.js` (`test:claims`) | **19** | **0** | Claim CRUD & IDOR |
| `notification.test.js` (`test:notifications`) | **16** | **0** | Notification & deadline dedupe |
| `ai.test.js` (`test:ai`) | **18** | **0** | Mocked Gemini client |
| `ai.chat.test.js` (`test:chat`) | **19** | **0** | Mocked Gemini client |
| `schemeIntegration.test.js` (`test:schemes`) | **12** | **0** | Scheme integration |
| **Total** | **234** | **0** | **All 14 suites green** |

*(Real external production reverse proxies, live Gmail SMTP, and live MongoDB Atlas clusters were not tested here.)*

---

## 10. Remaining Limitations & Deployment-Specific Requirements

1. **Unverified Production Topology:** Because no deployment descriptor in the repository confirms your exact production proxy chain, **SEC-03 cannot be considered closed in production until `TRUST_PROXY` is set and verified in the live hosting environment.**
2. **In-Memory Multi-Instance Scope (Shared with SEC-02):** Rate-limit counters still live in per-process `Map` buckets (per SEC-03 constraints prohibiting Redis/external stores); horizontal auto-scaling across multiple backend replicas will not share counters without a future distributed store.
3. **Host Header / CDN Edge Filtering:** If using hop-count mode (`TRUST_PROXY=1` or `2`) on a PaaS where direct origin access is not firewall-restricted, an attacker bypassing the edge CDN could still spoof headers; prefer network-restricted origin access or explicit proxy IP/CIDR allowlists wherever possible.

---

## 11. Manual Production Configuration Required

In your deployed backend environment (`back/.env` or hosting dashboard environment variables):
1. Identify the exact reverse-proxy topology in front of Node.js (e.g., local Nginx on loopback, private VPC load balancer, Render/Railway reverse proxy, or Cloudflare + platform proxy).
2. Set `TRUST_PROXY` explicitly:
   - **Nginx / Caddy on same host:** `TRUST_PROXY=loopback`
   - **Private VPC Load Balancer / Docker bridge:** `TRUST_PROXY=loopback,uniquelocal` (or the exact LB CIDR, e.g. `10.0.0.0/8`)
   - **Single-hop managed PaaS without static LB IPs (only if platform confirms 1 hop):** `TRUST_PROXY=1`
   - **Cloudflare + 1-hop PaaS (only if origin restricts non-Cloudflare traffic or uses authenticated origin pulls):** configure Cloudflare IP ranges + platform proxy or confirmed hop count (`TRUST_PROXY=2`)
   - **Direct server with no proxy:** leave unset or `TRUST_PROXY=false`
3. After deploying, verify from two distinct client networks (e.g., mobile carrier IP vs office Wi-Fi) that `POST /api/auth/forgot-password` or `POST /api/contact` throttles one client independently after 5 requests while the second client still succeeds.
