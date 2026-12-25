# CLAIMIT — PHASE 09 MANUAL OWNER CONFIGURATION CHECKLIST

**Purpose:** Every external, credential, DNS, cloud, and domain step that **cannot** be completed inside code alone and requires the project owner's direct action before launching ClaimIt to live users.

> **Security Rule:** Never paste real secrets, API keys, passwords, or database URIs into chat, git commits, or documentation. Store secrets strictly in your hosting provider's encrypted environment variable settings (or local private `.env` files outside git).

---

## Summary Table: Deployment Blockers vs Feature / Hardening Actions

| # | Action | Blocks Initial Deployment? | Classification |
|---:|---|---|---|
| 1 | MongoDB Atlas Cluster & Backup Policy | **YES (CRITICAL)** | `NEEDS OWNER ACTION` |
| 2 | Production DB User & Least-Privilege Roles | **YES (CRITICAL)** | `NEEDS OWNER ACTION` |
| 3 | Atlas Network Access Allowlist | **YES (HIGH)** | `NEEDS OWNER ACTION` |
| 4 | Replica Set & `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true` Verification | **YES (HIGH)** | `NEEDS OWNER ACTION` |
| 5 | Google OAuth Authorized JavaScript Origins (HTTPS Only) | Blocks Google Sign-In (`503` otherwise) | `BLOCKED BY DOMAIN` |
| 6 | Google OAuth Redirect URI / GIS Mode Verification | Blocks Google Sign-In if changed to redirect mode | `BLOCKED BY DOMAIN` |
| 7 | SMTP Provider Credentials & Verified Sender Identity | Blocks OTP Signup, Email Verify & Password Reset (`503` otherwise) | `NEEDS OWNER ACTION` |
| 8 | SPF / DKIM / DMARC DNS Email Authentication | Critical for Inbox vs Spam Placement | `BLOCKED BY DOMAIN` |
| 9 | Gemini API Key Provisioning (`AI_ENABLED`) | Optional (Deterministic fallback keeps core workflows usable) | `BLOCKED BY EXTERNAL SERVICE` |
| 10 | Frontend Static Hosting & CSP Origin Configuration | **YES (CRITICAL)** | `NEEDS OWNER ACTION` |
| 11 | Backend Hosting, `TRUST_PROXY` & Process Settings | **YES (CRITICAL)** | `NEEDS OWNER ACTION` |
| 12 | Custom Domain & DNS Configuration | **YES (Production Launch)** | `BLOCKED BY DOMAIN` |
| 13 | HTTPS / TLS & HSTS Verification | **YES (CRITICAL)** | `BLOCKED BY DOMAIN` |
| 14 | Full Production Environment Variable Provisioning | **YES (CRITICAL)** | `NEEDS CONFIGURATION` |
| 15 | Live Health, Readiness & Security-Header Smoke Checks | **YES (Post-Deploy Gate)** | `NEEDS OWNER ACTION` |
| 16 | End-to-End Dummy Account, Email & Google OAuth Verification | **YES (Pre-Launch Acceptance Gate)** | `NEEDS OWNER ACTION` |

---

## Detailed Action Items (1–16)

### 1. MongoDB Atlas Cluster Configuration
- **What needs to be done:** Provision a dedicated production MongoDB Atlas cluster (Replica Set topology, separate from dev/test databases), choose a cloud region close to your backend hosting region (e.g., `ap-south-1` Mumbai), and enable automated snapshots/backups (even Atlas M0 Flex/Free limitations should be noted: Continuous Cloud Backups require M10+; on M0, schedule regular `mongodump` exports externally).
- **Why it is required:** ClaimIt stores user accounts, saved schemes, claims, notifications, AI conversations, and email delivery logs in MongoDB. Production data must never share the local/test cluster, and replica-set transactions (`PERF` + `SEC`) require Replica Set topology.
- **Where configured:** MongoDB Atlas Console → *Database Deployments*.
- **Value/information needed:** Cluster SRV hostname (`<cluster>.mongodb.net`) and dedicated database name (e.g., `claimit_prod`).
- **How to verify success:** Cluster status shows **Active**, Primary + Secondary replica members healthy, and backup schedule active. After initial deploy/seeding, verify Mongoose indexes exist (`Scheme`, `Claim`, `SavedScheme`, `Notification`, `Conversation`, `ChatMessage`, `EmailDelivery`, `User`) and prune obsolete single-field indexes via controlled `syncIndexes()` in maintenance mode if migrating an existing DB.
- **Blocks deployment?** **Yes — Deployment Blocker.**

### 2. Production Database User & Least-Privilege Permissions
- **What needs to be done:** Create a dedicated SCRAM/password database user scoped strictly to `readWrite` on the single production database (e.g., `claimit_prod`). Do **not** grant `atlasAdmin`, `dbAdminAnyDatabase`, or `readWriteAnyDatabase`.
- **Why it is required:** Limits blast radius if application DB credentials are ever rotated or compromised.
- **Where configured:** MongoDB Atlas Console → *Security → Database Access*.
- **Value/information needed:** Strong generated username and URL-safe 24+ character random password embedded into backend `MONGO_URI`.
- **How to verify success:** Backend `/api/ready` returns `200 OK` (`database: "connected"`), while attempting administrative operations outside `claimit_prod` fails with authorization error.
- **Blocks deployment?** **Yes — Deployment Blocker.**

### 3. Network Access Configuration
- **What needs to be done:** Configure Atlas IP Access List to allow connections only from your backend host's static outbound NAT IPs (or Private Link / VPC Peering where supported). Avoid leaving `0.0.0.0/0` open in permanent production; if your PaaS uses dynamic outbound IPs and lacks static NAT, document that exact residual risk or upgrade/add an egress proxy.
- **Why it is required:** Prevents unauthorized internet-wide connection attempts against your database port.
- **Where configured:** MongoDB Atlas Console → *Security → Network Access*.
- **Value/information needed:** Backend service static egress IPv4 addresses / CIDR blocks.
- **How to verify success:** Production backend connects (`/api/ready` → `200`), and connection attempts from an unapproved IP time out / fail.
- **Blocks deployment?** **Yes — High-Severity Security Blocker.**

### 4. Replica-Set / Account Deletion Transaction Verification
- **What needs to be done:** Set `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true` in backend production environment variables, confirm your Atlas cluster supports multi-document ACID transactions (`mongodb+srv://...` Atlas M0+ Replica Set supports transactions on existing collections; collections are auto-created cleanly when schemas initialize), and test `DELETE /api/users/me` with a dummy account.
- **Why it is required:** `back/src/controllers/user.controller.js` (`deleteUserCascadeAtomic`) deletes records across 7 collections (`Claim`, `SavedScheme`, `Notification`, `EmailDelivery`, `ChatMessage`, `Conversation`, `User`). When transactions are unavailable and `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE` is omitted, it falls back to non-atomic snapshot compensation. Setting `=true` guarantees fail-closed `503 TRANSACTION_REQUIRED` rather than silent non-atomic partial deletes.
- **Where configured:** Backend Hosting Environment Variables (`REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true`) + Atlas Replica Set (`rs0` via `mongodb+srv://`).
- **Value/information needed:** Exact string `true` + Atlas `mongodb+srv://` URI.
- **How to verify success:** Register a dummy test account on staging/prod test DB, add 1 saved scheme + 1 claim, delete the account, and confirm `200 OK` and zero orphaned documents remain across all 7 collections.
- **Blocks deployment?** **Yes — Critical Data Integrity Blocker.**

### 5. Google OAuth Authorized JavaScript Origins
- **What needs to be done:** In Google Cloud Console, configure a Production OAuth 2.0 Web Client ID (separate from local dev if possible). Under **Authorized JavaScript origins**, add **only** your live HTTPS frontend origins (e.g., `https://claimit.example`, `https://www.claimit.example`). Remove any `http://` LAN IPs and optionally separate dev `localhost:5173` into a dedicated dev Client ID.
- **Why it is required:** Google Identity Services (`gsi/client`) strictly rejects browser popups from unlisted origins. Never leave wildcard or LAN origins on production credentials.
- **Where configured:** Google Cloud Console → *APIs & Services → Credentials → OAuth 2.0 Client IDs (Web application)*.
- **Value/information needed:** Live HTTPS frontend origin(s), e.g., `https://claimit.example` (no trailing slash, no path). Note: the **Client ID** (`GOOGLE_CLIENT_ID` on backend, `VITE_GOOGLE_CLIENT_ID` on frontend) must match identically. ClaimIt uses GIS ID-token verification (`google-auth-library`), so **no OAuth Client Secret needs to be placed in `.env` or frontend**.
- **How to verify success:** Open `https://claimit.example/login` in Chrome/Safari over HTTPS, click **Continue with Google**, complete sign-in, and verify `POST /api/auth/google` succeeds (`200`/`201`).
- **Blocks deployment?** Blocks Google Sign-In feature (core email/password login works if `GOOGLE_CLIENT_ID` is unset, returning `503` on Google OAuth endpoints).

### 6. Google OAuth Redirect URI Configuration
- **What needs to be done:** Confirm whether OAuth Consent Screen is set to **Production** (Published) rather than *Testing* (which limits users to 100 listed test accounts). Under ClaimIt's current GIS popup implementation (`front/src/components/shared/SocialLoginButton.jsx` using `ux_mode: "popup"` + ID token verification in `back/src/services/googleAuth.service.js`), **Authorized redirect URIs are not needed** for standard ID-token popup login, though some Google Console screens display an empty optional list (only **Authorized JavaScript origins** are used by GIS JS button popups). If you ever migrate to server-side `ux_mode: "redirect"`, you would add `https://api.yourdomain.example/api/auth/google/callback` then.
- **Why it is required:** Prevents `403 access_denied` ("App has not completed Google verification / Testing mode") for real public citizens.
- **Where configured:** Google Cloud Console → *Google Auth Platform / OAuth consent screen → Publishing status*.
- **Value/information needed:** App name ("ClaimIt"), verified support email, Privacy Policy URL (`https://claimit.example/privacy`), Terms URL (`https://claimit.example/terms`).
- **How to verify success:** Sign in using a Google account that was **never** added to any developer test-user allowlist.
- **Blocks deployment?** Blocks public Google Sign-In adoption until published.

### 7. SMTP Credentials & Verified Sender Identity
- **What needs to be done:** Provision a transactional SMTP relay (recommended: **Brevo** `smtp-relay.brevo.com:587` as configured in `back/src/services/email.service.js`, or another domain-verified relay), verify your custom sender domain/email (`EMAIL_FROM`), and set `EMAIL_PROVIDER`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_TIMEOUT_MS=10000`, `EMAIL_FROM`, `EMAIL_FROM_NAME=ClaimIt`, and `CONTACT_TO_EMAIL`.
- **Why it is required:** Registration OTP verification (`/api/auth/register`), password reset emails (`/api/auth/forgot-password`), email change OTPs, claim reminder notifications, and contact form inquiries depend on working SMTP. Missing SMTP fails closed with `503 EMAIL_NOT_CONFIGURED`.
- **Where configured:** SMTP Provider Dashboard (e.g., Brevo → *SMTP & API* + *Senders, Domains & Dedicated IPs*) and Backend Hosting Environment Variables.
- **Value/information needed:** SMTP relay login (`SMTP_USER`), SMTP key (`SMTP_PASS`), verified sender address (`EMAIL_FROM=no-reply@yourdomain.example`), support inbox (`CONTACT_TO_EMAIL`).
- **How to verify success:** Trigger `/api/auth/register` or `/api/contact` on staging with a controlled test mailbox and verify mail arrives within a few seconds without `EMAIL_NOT_CONFIGURED` or `502`/`500` errors.
- **Blocks deployment?** Blocks email registration/verification/reset (`503` if omitted; critical for public user launch).

### 8. SPF, DKIM & DMARC Configuration
- **What needs to be done:** Publish the DNS `TXT` / `CNAME` records provided by your SMTP provider (Brevo) on your sending domain:
  1. **SPF** (`TXT` at `@` authorizing `include:spf.brevo.com` alongside existing mailers)
  2. **DKIM** (`TXT` / `CNAME` selector keys from provider)
  3. **DMARC** (`TXT` at `_dmarc`, starting with `v=DMARC1; p=quarantine; rua=mailto:dmarc@yourdomain.example` then `p=reject` once verified)
- **Why it is required:** Without valid SPF + DKIM alignment matching `EMAIL_FROM`, Gmail/Outlook/Yahoo throttle or route ClaimIt OTP and password-reset emails straight into Spam. Notice also that consumer `@gmail.com` SMTP (`EMAIL_PROVIDER=gmail`) triggers daily sending caps (~500/day) and cannot pass custom-domain DMARC alignment.
- **Where configured:** Domain DNS Provider (Cloudflare / Route53 / Namecheap / GoDaddy).
- **Value/information needed:** Provider-generated DKIM selector records and SPF include directive.
- **How to verify success:** Inspect full email headers ("Show Original" in Gmail/Outlook) on a live test OTP email and confirm `SPF: PASS`, `DKIM: PASS`, and `DMARC: PASS`, and confirm delivery to Primary/Inbox rather than Spam.
- **Blocks deployment?** Blocks reliable public user email deliverability.

### 9. Gemini API Key Provisioning (`GEMINI_API_KEY`)
- **What needs to be done:** Generate a dedicated Google AI Studio / Gemini API key, set `AI_ENABLED=true`, `AI_PROVIDER=gemini`, `GEMINI_MODEL=gemini-2.5-flash` (approved free-tier Flash family enforced by `ai.provider.js`), and store `GEMINI_API_KEY` **only in Backend Environment Variables**. Optionally configure quota alerts in Google AI Studio / Cloud Billing.
- **Why it is required:** Powers Ask ClaimIt AI Chat (`/api/ai/chat`), natural-language scheme discovery filters (`/api/ai/scheme-discovery`), and eligibility explanations (`/api/ai/eligibility-explanation`). If omitted or quota-exhausted, ClaimIt falls back gracefully to deterministic local rules/guidance so core scheme discovery & eligibility remain functional.
- **Where configured:** Google AI Studio (`aistudio.google.com`) + Backend Hosting Environment Variables.
- **Value/information needed:** `GEMINI_API_KEY` (server-side only; **NEVER** set a `VITE_GEMINI_API_KEY` variable).
- **How to verify success:** On staging/prod with an authenticated test user, call Ask ClaimIt (`POST /api/ai/chat`) and confirm AI responses arrive cleanly without `"not_configured"` / `"auth_failed"` fallback notices or browser console leaks.
- **Blocks deployment?** Feature-specific only (core discovery/eligibility/claims continue working without AI).

### 10. Frontend Hosting Configuration
- **What needs to be done:** Configure static/SPA hosting (e.g., Vercel, Cloudflare Pages, or Netlify):
  - Root directory: `front`
  - Install command: `npm ci` (or `npm install`)
  - Build command: `npm run build`
  - Output directory: `dist`
  - Set `VITE_API_URL` (`https://api.yourdomain.example/api` for split-origin or omit if proxying `/api` same-origin) and `VITE_GOOGLE_CLIENT_ID` at build time.
  - **CRITICAL Split-Origin CSP Step:**
    - On **Netlify / Cloudflare Pages**: `vite.config.js` automatically injects `https://api.yourdomain.example` into `dist/_headers` during `vite build`, and `public/_redirects` copies into `dist/_redirects` for SPA routing.
    - On **Vercel with a separate backend domain**: `vercel.json` is static JSON — you MUST either append `https://api.yourdomain.example` explicitly into `front/vercel.json`'s `connect-src` directive before deploying, OR configure a same-origin `/api/*` proxy rewrite in Vercel so `VITE_API_URL` is `'self'`.
- **Why it is required:** Ensures SPA reloads on `/discover`, `/verify-email`, `/reset-password` do not 404, security headers apply at edge CDN responses, and `connect-src` permits API calls strictly to your verified HTTPS backend origin.
- **Where configured:** Frontend Hosting Dashboard (and `front/vercel.json` if deploying separate-origin on Vercel).
- **Value/information needed:** Exact production backend API HTTPS origin (`https://api.yourdomain.example`).
- **How to verify success:** Reload browser directly on `https://yourdomain.example/discover`, inspect Response Headers (`Content-Security-Policy`, `X-Frame-Options: DENY`, `Strict-Transport-Security`), and confirm API calls succeed with zero CSP errors.
- **Blocks deployment?** **Yes — Deployment Blocker.**

### 11. Backend Hosting Configuration
- **What needs to be done:** Configure Node.js `>=20` (tested on Node `24.15.0`) runtime service:
  - Root directory: `back`
  - Install command: `npm ci --omit=dev`
  - Start command: `npm start` (`node src/server.js`)
  - Health check path: `/api/health` (or `/api/ready` if orchestrator only routes traffic when DB is ready — verify retry thresholds since `/api/ready` checks live MongoDB connectivity!)
  - Configure `TRUST_PROXY`: inspect your hosting proxy topology and set e.g. `TRUST_PROXY=loopback,uniquelocal` (or verified exact hop count `1` on single-hop Render/Railway/Fly). **NEVER** set `TRUST_PROXY=true` or `*`.
- **Why it is required:** Production startup (`env.config.js`) validates `MONGO_URI`, 32+ char `JWT_SECRET` & `OTP_HASH_SECRET`, `CLIENT_URL`/`ALLOWED_ORIGINS`, and `TRUST_PROXY`, aborting immediately on insecure config.
- **Where configured:** Backend Cloud Hosting Dashboard (e.g., Render / Railway / Fly.io / AWS App Runner).
- **Value/information needed:** Exact reverse-proxy hop/CIDR behavior (`TRUST_PROXY`), port (hosting injects `PORT`, server binds `0.0.0.0`).
- **How to verify success:** Startup logs show `[DB] MongoDB connected successfully` and `[Server] Listening on http://0.0.0.0:... (env=production)` with **zero** `[Config] Warning:` lines (when all features configured).
- **Blocks deployment?** **Yes — Deployment Blocker.**

### 12. Domain & DNS Configuration
- **What needs to be done:** Point your custom domain(s) (e.g., `claimit.in` + `www.claimit.in` to frontend host, and optionally `api.claimit.in` to backend host) using provider A/ALIAS/CNAME DNS records. Ensure all domains listed in DNS match `CLIENT_URL` and `ALLOWED_ORIGINS` identically (`www` vs apex canonical redirect configured cleanly).
- **Why it is required:** CORS (`back/src/app.js`), Google OAuth origin checks, and email links (`CLIENT_URL`) rely on canonical production HTTPS domains.
- **Where configured:** DNS Registrar / Cloudflare DNS.
- **Value/information needed:** Hosting-assigned `CNAME` / `A` targets.
- **How to verify success:** `nslookup` / `dig` resolves both frontend domain (`claimit.in`) and backend API domain (`api.claimit.in`) cleanly with zero stale CNAME loops.
- **Blocks deployment?** **Yes (for custom-domain launch).**

### 13. HTTPS Verification
- **What needs to be done:** Ensure automatic TLS/SSL provisioning completes on both frontend and backend domains, enforce HTTP → HTTPS permanent redirects, verify HTTPS certificate validity, and check that Express sees `req.secure === true` (emitting `Strict-Transport-Security: max-age=31536000`).
- **Why it is required:** Protects JWT Bearer tokens, passwords, OTPs, PII, and is mandatory for Google Identity Services outside `localhost`.
- **Where configured:** Frontend/Backend Hosting SSL Settings & DNS/CDN Proxy (`SSL Full (strict)` if behind Cloudflare).
- **Value/information needed:** Managed TLS certificates for both frontend & API domains.
- **How to verify success:** Run `curl -I https://api.yourdomain.example/api/health` and confirm `200 OK` plus `Strict-Transport-Security: max-age=31536000`, and verify zero mixed-content warnings in Chrome DevTools.
- **Blocks deployment?** **Yes — Critical Security Blocker.**

### 14. Production Environment Variable Provisioning
- **What needs to be done:** Populate every required and applicable optional variable in Backend & Frontend hosting dashboards using `back/.env.production.example` and `front/.env.production.example` as templates:
  - Generate fresh, unique 32+ random character secrets for `JWT_SECRET` and `OTP_HASH_SECRET` (do not reuse dev secrets; do not share identical strings across both).
  - Verify `NODE_ENV=production`, `CLIENT_URL=https://...`, `ALLOWED_ORIGINS=https://...`, `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true`, `TRUST_PROXY=...`, `ADMIN_EMAILS`/`ADMIN_USER_IDS`/`ADMIN_API_KEY` (if admin closed-scheme queries are needed).
- **Why it is required:** Startup validation aborts with `INVALID_STARTUP_CONFIG` if `NODE_ENV=production` lacks valid `MONGO_URI`, 32+ char diverse `JWT_SECRET`/`OTP_HASH_SECRET`, valid `TRUST_PROXY`, or non-empty valid `CLIENT_URL`/`ALLOWED_ORIGINS`.
- **Where configured:** Backend Hosting Secrets Panel & Frontend Build Environment Variables.
- **Value/information needed:** Strong secrets + verified domain/provider values.
- **How to verify success:** Backend starts with zero fatal errors or advisory warnings; frontend build completes cleanly.
- **Blocks deployment?** **Yes — Deployment Blocker.**

### 15. Production Health Checks & Security Verification
- **What needs to be done:** Configure automated platform monitoring/uptime checks and run immediate post-deploy smoke checks:
  1. `GET https://api.yourdomain.example/api/health` → `200 OK` (`status: "ok"`)
  2. `GET https://api.yourdomain.example/api/ready` → `200 OK` (`database: "connected"`)
  3. CORS check: allowed origin passes (`Access-Control-Allow-Origin`), arbitrary external origin returns `403`, LAN HTTP origins (`http://192.168.x.x:5173`, `http://172.26.83.162:5173`) return **`403`** in production!
  4. Header inspection: verify `Content-Security-Policy` contains zero `localhost`, `127.0.0.1`, `ws:`, `'unsafe-eval'`, or LAN IPs, and omits `'unsafe-inline'` in `script-src`.
  5. Rate-limit proxy verification: confirm repeated failed `/api/auth/login` calls decrement `X-RateLimit-Remaining` cleanly for the real client IP (validating `TRUST_PROXY` is resolving client IP accurately without allowing spoofed `X-Forwarded-For` bypass!).
  6. Run Lighthouse mobile audit (`npx lighthouse https://yourdomain.example --preset=mobile`) on deployed HTTPS site to capture Phase 09 live CWV baseline (FCP, LCP, CLS, Speed Index).
- **Why it is required:** Confirms live edge reverse-proxy, TLS, DNS, CSP, and rate limiting all interoperate properly outside localhost.
- **Where configured:** Monitoring Tool (UptimeRobot / Render Health Check) + Terminal verification post-deploy.
- **Value/information needed:** Live production HTTPS URLs.
- **How to verify success:** All 5 automated HTTP checks return expected statuses/headers and Lighthouse mobile audit runs cleanly.
- **Blocks deployment?** **Yes — Post-Deploy Release Gate.**

### 16. Final Real-World Authentication, Email & Deletion Verification
- **What needs to be done:** Using a controlled disposable test email/Google account (never real user data):
  1. Register via `/register` → verify OTP email arrives in Inbox (not Spam), verify OTP completes registration and logs in cleanly.
  2. Test `/forgot-password` → verify reset link points to live `https://` `CLIENT_URL` and resets password cleanly (and invalidates previous JWTs!).
  3. Test Google Sign-In (`POST /api/auth/google`) over live HTTPS frontend on both desktop & mobile browsers.
  4. Verify profile save, Discover filtering, Eligibility calculation, Save Scheme, Create Claim, Notification feed, and Ask ClaimIt AI Chat.
  5. Verify account deletion (`DELETE /api/users/me`) executes transactionally cleanly, then confirm DB hygiene.
- **Why it is required:** Final proof that third-party integrations (Atlas transactions, live SMTP relay + SPF/DKIM/DMARC, Google OAuth popup + verified client ID, Gemini quota/key) work end-to-end with real credentials.
- **Where configured:** Live Staging / Pre-Release Production environment.
- **Value/information needed:** Controlled QA mailbox & QA Google account.
- **How to verify success:** All flows succeed cleanly with zero browser console CSP/CORS errors and zero server 5xx errors in platform logs.
- **Blocks deployment?** **Yes — Public Launch Acceptance Gate.**
