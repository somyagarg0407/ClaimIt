# ClaimIt Mobile / LAN Connectivity Fix Report

**Date:** December 25, 2026  
**Workspace:** `E:\ClaimIt AG`  
**Target Archive:** `CLAIMIT_MOBILE_LAN_CONNECTIVITY_FIX.zip`

---

## 1. Root Cause

When accessing ClaimIt over a private LAN IP address (e.g., frontend at `http://172.26.83.162:5173` communicating with backend at `http://172.26.83.162:5000`), the browser blocked API calls with:

```text
Connecting to http://172.26.83.162:5000/api/auth/login violates the Content Security Policy directive: connect-src.
```

### Exact Technical Cause

1. **`front/src/lib/api.js` (`resolveApiBaseUrl`):** Already detected private RFC1918 hostnames (`192.168.x.x`, `10.x.x.x`, `172.16.0.0/12`) on HTTP and resolved the backend base URL to `http://<hostname>:5000/api` (e.g., `http://172.26.83.162:5000/api`).
2. **Backend CORS (`back/src/app.js`):** Already permitted non-production RFC1918 LAN Vite origins (`http://172.26.83.162:5173` / `:4173`) via `PRIVATE_LAN_ORIGIN_RE` when `NODE_ENV !== "production"`.
3. **Frontend Vite Dev/Preview CSP (`front/vite.config.js`):** `DEV_CSP` (for `vite` dev server) and `buildPreviewCsp` (for `vite preview`) hardcoded only `http://localhost:5000`, `http://127.0.0.1:5000`, `http(s)/ws://localhost:5173`, and `127.0.0.1:5173` in `connect-src`. Neither host network interface IPs nor private RFC1918 `Host` header origins were allowed, causing Chromium/mobile browsers to block `fetch("http://172.26.83.162:5000/api/...")` and Vite HMR `ws://172.26.83.162:5173`.
4. **Backend Development CSP (`back/src/config/securityHeaders.config.js`):** Helmet's non-production `buildCspDirectives` similarly only added `localhost` and `127.0.0.1` in `connect-src`, without host/request private RFC1918 LAN IP dev origins.

---

## 2. Files Changed

| File | Change Summary |
|---|---|
| `front/vite.config.js` | Added strict RFC1918 IPv4 validator (`isPrivateLanIpv4`), local network enumeration (`collectPrivateLanIps`), dev local HTTP origin extractor (`extractDevLocalOrigin`), dynamic `buildDevCsp`, updated `buildPreviewCsp`, and `lanDevAndPreviewCspPlugin` to allow valid private LAN dev/preview API and HMR WebSocket origins without wildcards or production leakage. |
| `back/src/config/securityHeaders.config.js` | Added `isPrivateLanIpv4`, `collectPrivateLanIps`, and `extractRequestPrivateLanIps`; non-production Helmet CSP (`buildCspDirectives` + `getHelmetMiddlewareForRequest`) permits validated RFC1918 dev origins (`:5000`, `:5173`, `ws://:5173`, `:4173`), while `NODE_ENV=production` strictly strips all loopback/LAN/HTTP/WS origins. |
| `back/src/scripts/securityHeadersAndCsp.test.js` | Added Test 11 verifying RFC1918 IP classification, Vite dev/preview LAN CSP generation, plugin Host-header handling (and rejection of `8.8.8.8` / arbitrary domains), and zero LAN leakage in production CSP. |
| `back/src/scripts/mobileCorsAndHealth.test.js` | Added Test 7 verifying `http://172.26.83.162:5173` and `:4173` CORS allowlist & `OPTIONS /api/auth/login` preflight in dev, RFC1918 `172.15`/`172.32` boundary rejection, non-Vite port rejection, and production 403 blocking. |
| `front/src/lib/mobileApiAndAuth.test.mjs` | Added Test 12 verifying `resolveApiBaseUrl` resolves `http://172.26.83.162:5173` -> `http://172.26.83.162:5000/api` while preserving the Google OAuth HTTPS origin warning. |
| `docs/qa/MOBILE_LAN_CONNECTIVITY_FIX_REPORT.md` | This report. |
| `docs/qa/MOBILE_LAN_CONNECTIVITY_UPDATE_INSTRUCTIONS.md` | Manual application and verification instructions for `E:\ClaimIt Test`. |

---

## 3. CSP & CORS Changes

### Frontend (`front/vite.config.js`)

- **Strict RFC1918 validation (`isPrivateLanIpv4`):** Permits only dotted IPv4 addresses in `10.0.0.0/8`, `172.16.0.0/12`, and `192.168.0.0/16` with valid `0–255` octets and no leading zeros (blocking octal ambiguity, link-local `169.254.169.254`, public IPs, and hostnames).
- **Development (`vite` dev server):**
  - Enumerates active host private IPv4 interfaces (`collectPrivateLanIps()`) and validates any HTTP private LAN / loopback `VITE_API_URL` (`extractDevLocalOrigin`) for `server.headers["Content-Security-Policy"]`.
  - `lanDevAndPreviewCspPlugin` (`configureServer`) inspects incoming `req.headers.host`; if it is a validated RFC1918 IPv4 address (e.g. `172.26.83.162:5173`), sets `connect-src` for that response to explicitly include `http://<ip>:5000`, `http://<ip>:<devPort>`, and `ws://<ip>:<devPort>` alongside `localhost` and `127.0.0.1`.
  - Public IPs (e.g. `8.8.8.8:5173`) and arbitrary hostnames (e.g. `attacker.example:5173`) are never added.
- **Local Preview (`vite preview`):**
  - `preview.headers` retains strict `script-src 'self' https://accounts.google.com/gsi/client` (no `'unsafe-inline'`).
  - `configurePreviewServer` injects `http://<ip>:5000` and `http://<ip>:<previewPort>` into `connect-src` only when accessed over a validated RFC1918 LAN IP `Host` header.
- **Production Builds (`vite build`, `dist/_headers`, `front/vercel.json`):**
  - Unchanged and strict. `injectApiOriginIntoDistHeaders` still accepts only `extractStrictHttpsOrigin(VITE_API_URL)`; local HTTP/LAN `VITE_API_URL` values or host LAN IPs never appear in `dist/_headers` or `vercel.json`.

### Backend CSP (`back/src/config/securityHeaders.config.js`) & CORS (`back/src/app.js`)

- **Backend CSP:** In non-production (`NODE_ENV !== "production"`), `buildCspDirectives` and `getHelmetMiddlewareForRequest(req)` include validated RFC1918 LAN IPs from host network interfaces and incoming `Host`/`Origin` headers (`http://<ip>:<PORT>`, `http://<ip>:5173`, `ws://<ip>:5173`, `http://<ip>:4173`). In `production`, `lanIps` is forced empty and `extractRequestPrivateLanIps` is skipped, keeping `connect-src` strictly `['self', 'https://accounts.google.com/gsi/', ...validatedHttpsCSP_CONNECT_SOURCES]`.
- **Backend CORS (`back/src/app.js`):** Audited and left intact without loosening. `PRIVATE_LAN_ORIGIN_RE` already allows `http://192.168.x.x`, `http://10.x.x.x`, and `http://172.(16-31).x.x` on Vite dev/preview ports (`:5173`, `:4173`, or `:80`) only when `NODE_ENV !== "production"`, and blocks them with HTTP 403 in production unless explicitly allowlisted.

---

## 4. Security Considerations

1. **No wildcards or broad scheme rules:** Never emits `*`, `http:`, `https:`, or `ws:` in `connect-src`. Every allowed LAN origin is an explicit `http://<validated-rfc1918-ip>:<port>` or `ws://<validated-rfc1918-ip>:<port>`.
2. **Production isolation:** Production CSP directives (`buildCspDirectives({ isProduction: true })`), `front/public/_headers`, `front/dist/_headers`, `front/vercel.json`, and production CORS (`isOriginAllowed` when `NODE_ENV=production`) reject private LAN IPs, `localhost`, `127.0.0.1`, `http:`, and `ws:`.
3. **DNS rebinding protection preserved:** `server.allowedHosts` remains `devAllowedHosts` (array from `VITE_DEV_ALLOWED_HOSTS`, not `true`), relying on Vite's native IPv4/IPv6 Host allowance while still blocking unauthorized external domain `Host` headers.
4. **Google OAuth HTTPS policy preserved:** `front/src/lib/googleAuth.js` (`getGoogleOriginContextWarning`) was preserved without bypassing HTTPS enforcement on non-localhost HTTP origins.
5. **Centralized API client coverage:** Verified all frontend pages (`/auth/login`, `/auth/register`, `/users/me`, `/schemes`, `/saved-schemes`, `/notifications`, `/claims`, `/ai/*`, `/contact`) route requests through `apiRequest()` in `front/src/lib/api.js`, which uses `resolveApiBaseUrl()`.

---

## 5. Verification & Test Results

> **Verification Scope Distinction:** All checks below were executed via automated Node test runners, ESLint, Vite production build, and live programmatic Vite `createServer`/`preview` HTTP requests inside `E:\ClaimIt AG`. **Physical mobile phone testing over Wi-Fi and interactive GUI browser testing were NOT performed in this session** and must be run manually in `E:\ClaimIt Test`.

### Frontend Checks (`E:\ClaimIt AG\front`)

| Check | Command | Result |
|---|---|---|
| ESLint | `npm run lint` | Passed (0 errors, 0 warnings) |
| Production Build | `npm run build` | Passed (`vite v8.4.5`, 2002 modules, `dist/_headers` verified strict) |
| Auth helpers tests | `node src/lib/authHelpers.test.mjs` | **14 passed, 0 failed** |
| Mobile API & auth tests | `node src/lib/mobileApiAndAuth.test.mjs` | **12 passed, 0 failed** |
| Scheme recommendations tests | `node src/lib/schemeRecommendations.test.mjs` | **13 passed, 0 failed** |
| Notification helpers tests | `node src/lib/notificationHelpers.test.mjs` | **5 passed, 0 failed** |
| **Frontend Test Total** | | **44 passed, 0 failed** |

### Live Vite Server Header Verification (`E:\ClaimIt AG\front`)

- **Vite Dev (`createServer`, `Host: 172.26.83.162:5173`):** HTTP 200; `connect-src` includes `http://172.26.83.162:5000`, `http://172.26.83.162:5173`, `ws://172.26.83.162:5173`, plus `localhost`/`127.0.0.1`.
- **Vite Dev (`Host: localhost:5173`):** HTTP 200; desktop `localhost` CSP unaffected.
- **Vite Dev (`Host: 8.8.8.8:5173`):** HTTP 200; `8.8.8.8` excluded from `connect-src`.
- **Vite Preview (`preview`, `Host: 172.26.83.162:4173`):** HTTP 200; `connect-src` includes `http://172.26.83.162:5000` while `script-src` omits `'unsafe-inline'`.
- **Vite Preview (`Host: localhost:4173`):** HTTP 200; `172.26.83.162` excluded from `connect-src`.

### Backend Checks (`E:\ClaimIt AG\back`)

Executed full `npm test` (20 suites): **320 passed, 0 failed** (exit code 0).

| Suite | Result |
|---|---|
| `eligibility.test.js` | 62 passed, 0 failed |
| `claim.test.js` | 19 passed, 0 failed |
| `notification.test.js` | 16 passed, 0 failed |
| `ai.test.js` | 18 passed, 0 failed |
| `ai.chat.test.js` | 19 passed, 0 failed |
| `schemeIntegration.test.js` | 12 passed, 0 failed |
| `googleAuth.test.js` | 29 passed, 0 failed |
| `passwordReset.test.js` | 16 passed, 0 failed |
| `mobileCorsAndHealth.test.js` | **7 passed, 0 failed** |
| `securityAndIntegrity.test.js` | 8 passed, 0 failed |
| `otpAndAccountDelete.test.js` | 13 passed, 0 failed |
| `emailBrandingAndDeliverability.test.js` | 7 passed, 0 failed |
| `authRateLimit.test.js` | 15 passed, 0 failed |
| `proxyIpRateLimit.test.js` | 12 passed, 0 failed |
| `jwtRevocation.test.js` | 9 passed, 0 failed |
| `securityHeadersAndCsp.test.js` | **11 passed, 0 failed** |
| `regexAndMalformedInput.test.js` | 13 passed, 0 failed |
| `productionErrorHandling.test.js` | 15 passed, 0 failed |
| `phase07AuditFixes.test.js` | 13 passed, 0 failed |
| `phase08Performance.test.js` | 6 passed, 0 failed |

---

## 6. Remaining Limitations

1. **Google OAuth on HTTP LAN IP:** Google Identity Services (GIS) rejects Google Sign-In/Sign-Up on non-`localhost` plain HTTP origins (`http://172.26.83.162:5173`). ClaimIt preserves this HTTPS requirement and surfaces a warning banner instructing mobile LAN users to use HTTPS or email/password authentication.
2. **Custom Non-Default Backend Dev Ports (`resolveApiBaseUrl`):** When `VITE_API_URL` is unset, `front/src/lib/api.js` derives `http://<lan-ip>:5000/api`. If the backend runs on a port other than `5000` during LAN testing, set `VITE_API_URL=http://<lan-ip>:<port>/api` in `front/.env` (which `vite.config.js` permits in dev via `extractDevLocalOrigin`).
3. **Physical Mobile Device Verification:** End-to-end interactive testing from a phone browser on LAN (`http://172.26.83.162:5173`) against `ClaimIt Test` (login, register, profile, Discover schemes, saved schemes, notifications) should be performed manually after applying the update to `E:\ClaimIt Test`.
