# ClaimIt — SEC-07 (`npm test`) Failure & `.env` Isolation Investigation Report

**Date:** December 25, 2026  
**Workspace:** `E:\ClaimIt AG` *(strictly isolated from `E:\ClaimIt Test`, `E:\ClaimIt`, and real `.env` files)*  
**Status:** **Root Cause Identified, Reproduced, Fixed & Verified (`327/327` Backend, `45/45` Frontend)**

---

## 1. Executive Summary

Following reorganization of the real backend `.env` in `E:\ClaimIt Test`, `npm run test:phase09` passed (`6/6`), whereas `npm test` failed inside `back/src/scripts/productionErrorHandling.test.js` (SEC-07) after emitting four `[Config] Warning:` lines (`GOOGLE_CLIENT_ID`, `SMTP credentials`, `GEMINI_API_KEY`, and `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE`).

Investigation in `E:\ClaimIt AG` established **two distinct findings**:

1. **The four `[Config] Warning:` messages are expected synthetic test-fixture behavior — NOT a `dotenv` bug or failure to load the real `.env`:**
   - Inside `productionErrorHandling.test.js` (`Test 19 & 20`, `Test 21`, and `Test 23`), the suite intentionally calls `startServer({ env: ... })` with minimal synthetic `env` objects (rather than `process.env`) that omit optional integrations (`GOOGLE_CLIENT_ID`, `SMTP_USER`/`SMTP_PASS`, `GEMINI_API_KEY`) and `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE`.
   - `assertValidStartupConfig({ env })` therefore emits those four warnings for the synthetic test object. Previously in `Test 19 & 20`, `console.warn` was muted *after* the invalid-config `startServer` call and `console.log` was left muted afterward; `Test 23` also left `console.warn` unmuted around its synthetic `startServer` rejection check, causing those four synthetic warnings to print prominently right beside test failures/completion.
2. **Genuine `.env` test-isolation bug in SEC-07 (`productionErrorHandling.test.js`) when an on-disk `back/.env` exists:**
   - `productionErrorHandling.test.js` imports `../server` at module load time (`line 60`), and `back/src/server.js` calls `require("dotenv").config()` at `line 1`.
   - In an `.env`-free workspace (`E:\ClaimIt AG`), `dotenv` injects `0` variables. In `E:\ClaimIt Test\back` (where `.env` exists on disk), `dotenv.config()` injects `.env` variables into `process.env` **before `run()` starts**.
   - Before this fix, `productionErrorHandling.test.js` did not isolate `.env`-injected variables (`CSP_REPORT_ONLY`, `CSP_CONNECT_SOURCES`, `TRUST_PROXY`, `ALLOWED_ORIGINS`, `MONGO_URI`, etc.) or isolate `Test 23`'s child `spawnSync` `cwd`. When a real/reorganized `.env` sets `CSP_REPORT_ONLY=true`, Helmet switches responses from `content-security-policy` to `content-security-policy-report-only`, causing `Tests 1` and `7, 8 & 10` to fail with `AssertionError` (`13 passed, 2 failed`, exit code `1`) and halting `npm test`.

No application production code in `back/src/config/`, `back/src/server.js`, or any controller/service required changes. The fix is scoped cleanly to `back/src/scripts/productionErrorHandling.test.js`.

---

## 2. Exact Root Cause & Mechanism Trace

### 2.1 How SEC-07 Loads Environment Variables vs Synthetic Fixtures

1. **Module load:** `back/src/scripts/productionErrorHandling.test.js` loads `back/src/server.js` (`line 60`), whose first line runs `require("dotenv").config()`.
2. **Real `dotenv` behavior (`dotenv v17.4.2`, `back/node_modules/dotenv/lib/main.js`):**
   - `dotenv.config()` parses `.env` in `process.cwd()` and skips keys already defined as own properties on `process.env` (`Object.prototype.hasOwnProperty.call(processEnv, key)`).
   - Every variable present only in `.env` (not pre-set in the shell or lines `23–27` of the test file) is injected into `process.env`.
3. **Why `Test 1` & `Test 7, 8 & 10` failed when `.env` existed:**
   - `back/.env.example` / `back/.env.production.example` document `CSP_REPORT_ONLY` (supported by `back/src/config/securityHeaders.config.js`).
   - Previously, `productionErrorHandling.test.js` never cleared `.env`-injected keys such as `CSP_REPORT_ONLY` or `ALLOWED_ORIGINS` / `CSP_CONNECT_SOURCES` in `run()`, and `Test 23` spawned `node src/server.js` using `back/` as its default `cwd` (allowing child `server.js` to re-read `back/.env`).
   - Setting `CSP_REPORT_ONLY=true` in `.env` caused `assert.ok(res.headers["content-security-policy"])` in `Test 1, 2, 3, 4, 5 & 10` and `Test 7, 8 & 10` to throw `AssertionError`, failing `productionErrorHandling.test.js` (`13 passed, 2 failed`, exit code `1`) while `Test 25` was not yet present and `npm test` aborted before reaching `phase09ProductionReadiness.test.js`.
4. **Why `[Config] Warning:` messages still appeared:**
   - `Test 19 & 20` passed synthetic `{ NODE_ENV: "production", MONGO_URI: "", JWT_SECRET: "" }`, `Test 21` passed `buildValidProdEnv({ MONGO_URI: TEST_MONGO_URI })`, and `Test 23` passed `buildValidProdEnv({ TRUST_PROXY: "true", MONGO_URI: "" })`.
   - `buildValidProdEnv()` intentionally omits `GOOGLE_CLIENT_ID`, `SMTP_USER`/`SMTP_PASS`, `GEMINI_API_KEY`, and `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE`. Calling `startServer({ env: ... })` passes that stripped synthetic `env` object directly into `assertValidStartupConfig()`, which logs the four `[Config] Warning:` lines regardless of what is in `.env`.
   - Note: `phase09ProductionReadiness.test.js` `Test 4` likewise calls `startServer` with a synthetic env containing `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE: "true"` and omitting the three optional services (`GOOGLE_CLIENT_ID`, SMTP, `GEMINI_API_KEY`), so those three expected synthetic warnings print cleanly there while `Test 4` passes `6/6`.

---

## 3. Verification of `.env` Variables Against Backend Configuration Code

Every variable defined across `back/.env.production.example` and `back/.env.example` was verified directly in backend source code:

| Variable Group | Verified Variables | Backend Reader(s) & Behavior |
|---|---|---|
| Core & Runtime | `NODE_ENV`, `HOST`, `PORT` | `server.js`, `env.config.js`, `securityHeaders.config.js`, `errorHandler.middleware.js`, `app.js` |
| MongoDB & Tx | `MONGO_URI`, `MONGO_MAX_POOL_SIZE`, `MONGO_MIN_POOL_SIZE`, `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE` | `config/db.js` (`maxPoolSize` min `5` fallback `20`, `minPoolSize` fallback `2`, `10s` timeouts), `config/env.config.js`, `controllers/user.controller.js` (`503 TRANSACTION_REQUIRED` when `"true"` on non-replica-set) |
| Secrets | `JWT_SECRET`, `OTP_HASH_SECRET` | `config/env.config.js` (`>=32` chars, `>=4` distinct chars, non-placeholder in production), `middlewares/auth.middleware.js`, `controllers/auth.controller.js`, `controllers/scheme.controller.js` |
| Proxy & Origins | `TRUST_PROXY`, `CLIENT_URL`, `ALLOWED_ORIGINS` | `config/proxy.config.js`, `config/env.config.js`, `app.js` (`buildAllowedOrigins()`, `normalizeOrigin()`) |
| Helmet / CSP | `CSP_REPORT_ONLY`, `CSP_CONNECT_SOURCES` | `config/securityHeaders.config.js`, `config/env.config.js` (strict HTTPS `connect-src` validation) |
| Google OAuth | `GOOGLE_CLIENT_ID` | `services/googleAuth.service.js`, `config/env.config.js` (`503` fail-closed when unset) |
| Email / SMTP | `EMAIL_PROVIDER`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_TIMEOUT_MS`, `EMAIL_FROM`, `EMAIL_FROM_NAME`, `CONTACT_TO_EMAIL` | `services/email.service.js` (`smtp-relay.brevo.com:587`, bounded `connectionTimeout`/`greetingTimeout`/`socketTimeout` via `SMTP_TIMEOUT_MS`), `templates/emailTemplates.js`, `controllers/contact.controller.js`, `config/env.config.js` |
| AI / Gemini | `AI_ENABLED`, `AI_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_REQUEST_TIMEOUT_MS`, `AI_RATE_LIMIT_MAX`, `AI_RATE_LIMIT_WINDOW_MS`, `AI_DAILY_RATE_LIMIT_MAX`, `AI_DAILY_RATE_LIMIT_WINDOW_MS` | `services/ai/ai.provider.js` (server-side `x-goog-api-key`, approved Flash models, deterministic fallback), `middlewares/rateLimit.middleware.js`, `routes/ai.routes.js`, `config/env.config.js` |
| Admin / Scheduler / Rate Limits | `ADMIN_EMAILS`, `ADMIN_USER_IDS`, `ADMIN_API_KEY`, `SCHEDULER_TIMEZONE`, `RATE_LIMIT_MAX_BUCKETS`, `OTP_MAX_ATTEMPTS`, `OTP_RESEND_COOLDOWN_SECONDS`, auth/OTP window & max overrides | `controllers/scheme.controller.js`, `services/scheduler.service.js`, `services/notification.service.js`, `middlewares/rateLimit.middleware.js`, `routes/auth.routes.js`, `routes/user.routes.js`, `routes/contact.routes.js`, `controllers/auth.controller.js`, `controllers/user.controller.js` |

*(Note: No backend config loading regression exists; `dotenv.config()` + `assertValidStartupConfig()` load and validate all of the above cleanly.)*

---

## 4. Fix Implemented (`back/src/scripts/productionErrorHandling.test.js`)

Smallest safe test-isolation fix implemented in `E:\ClaimIt AG\back\src\scripts\productionErrorHandling.test.js` without changing application source behavior or weakening assertions:

1. **Isolate `.env`-injected keys inside `run()` (`ENV_KEYS_TO_ISOLATE`):** Saves and clears `CSP_REPORT_ONLY`, `CSP_CONNECT_SOURCES`, `PORT`, `HOST`, `ALLOWED_ORIGINS`, `TRUST_PROXY`, `MONGO_URI`, `MONGO_MAX_POOL_SIZE`, `MONGO_MIN_POOL_SIZE`, `GOOGLE_CLIENT_ID`, `EMAIL_PROVIDER`, `SMTP_*`, `EMAIL_FROM*`, `CONTACT_TO_EMAIL`, `GEMINI_API_KEY`, `ADMIN_API_KEY`, and `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE` for the duration of the SEC-07 test run, restoring original values in `finally`.
2. **Scope `console.log`/`console.warn` muting tightly (`try ... finally`):** Wraps synthetic `startServer()` calls in `Test 19 & 20`, `Test 21`, and `Test 23` so synthetic missing-optional-var warnings do not pollute test output or swallow subsequent `✓` / `✗` test lines.
3. **Isolate `Test 23` subprocess `cwd`:** Spawns `node src/server.js` inside a temporary `fs.mkdtempSync(path.join(os.tmpdir(), "claimit-sec07-spawn-"))` directory (removed in `finally`) so any on-disk `back/.env` cannot leak into the startup-failure subprocess test.
4. **Added `Test 25` (`dotenv` reorganized `.env` loading test):** Creates a temporary synthetic `.env` configuring all reorganized production variables (`MONGO_*`, `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true`, `JWT_SECRET`, `OTP_HASH_SECRET`, `TRUST_PROXY`, `CLIENT_URL`, `ALLOWED_ORIGINS`, `CSP_*`, `GOOGLE_CLIENT_ID`, `EMAIL_*`, `SMTP_*`, `CONTACT_TO_EMAIL`, `AI_*`, `GEMINI_*`, `SCHEDULER_TIMEZONE`) in an isolated temp `cwd`, loads it via `require("dotenv").config({ quiet: true })`, and verifies `assertValidStartupConfig()` returns `valid: true`, `warnings: []`, and `googleOAuthConfigured: true`, `smtpConfigured: true`, `aiConfigured: true`.

---

## 5. Reproduction & Verification Results (Observed in `E:\ClaimIt AG`)

### A. Reorganized `.env` Scratch Simulation (Including `CSP_REPORT_ONLY=true`)

Using a temporary directory under `$env:TEMP` with a 34-variable synthetic `.env` (cleaned up immediately after execution; zero changes to project `.env` files):

| Script Run Under Simulated `.env` `cwd` | Result |
|---|---|
| `productionErrorHandling.test.js` (`injected env (31) from .env` + `CSP_REPORT_ONLY=true`) | **16 passed, 0 failed** (Exit `0`, zero stray `[Config] Warning:` lines) |
| `securityHeadersAndCsp.test.js` | **11 passed, 0 failed** (Exit `0`) |
| `phase09ProductionReadiness.test.js` (`injected env (34) from .env`) | **6 passed, 0 failed** (Exit `0`) |

### B. Full Workspace Verification in `E:\ClaimIt AG` After Final Edit

- **Backend `npm run test:production-security`:** **16 passed, 0 failed** (Exit `0`)
- **Backend `npm run test:phase09`:** **6 passed, 0 failed** (Exit `0`)
- **Backend Complete `npm test` (21/21 suites, 47s):** **327 passed, 0 failed** (Exit `0`)
  - Including `productionErrorHandling.test.js`: **16 passed, 0 failed** (up from 15 with `Test 25`), `phase07AuditFixes.test.js`: **13 passed, 0 failed**, `phase08Performance.test.js`: **6 passed, 0 failed**, `phase09ProductionReadiness.test.js`: **6 passed, 0 failed**.
- **Frontend Verification (`E:\ClaimIt AG\front`):**
  - `npm run lint`: **PASS** (`0` errors, `0` warnings)
  - `npm run build`: **PASS** (`vite build` in `2.43 s`, `0` errors)
  - Unit tests (`authHelpers.test.mjs` `14/14`, `mobileApiAndAuth.test.mjs` `13/13`, `notificationHelpers.test.mjs` `5/5`, `schemeRecommendations.test.mjs` `13/13`): **45 passed, 0 failed**
- **`npm audit`:** `back` = `0 vulnerabilities`, `front` = `0 vulnerabilities`

---

## 6. Deliverables Updated

1. `back/src/scripts/productionErrorHandling.test.js` (isolated `.env` keys/cwd, scoped synthetic `console.warn`/`log` muting, added `Test 25`)
2. `docs/qa/SEC07_ENV_ISOLATION_INVESTIGATION_REPORT.md` (this report)
3. Updated Phase 09 closure documentation (`CLAIMIT_PHASE09_FINAL_CLOSURE_REPORT.md`, `docs/production-readiness/PHASE_09_FINAL_READINESS_REPORT.md`, `CLAIMIT_PHASE09_UPDATE_INSTRUCTIONS.md`) packaged inside the single consolidated archive `CLAIMIT_PHASE09_FINAL_CLOSURE.zip`.
