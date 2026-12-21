# ClaimIt Phase 03 — Security & Regression Test Report (`PHASE03_SECURITY_REGRESSION_REPORT.md`)

**Date:** 2026-12-21  
**Workspace:** `E:\ClaimIt AG`

---

## 1. Automated Suite Summary (Post-Final-Edit)

- **Backend Test Suites (15 scripts): `235 passed, 0 failed`**
  - `eligibility.test.js`: 62 passed, 0 failed
  - `claim.test.js`: 19 passed, 0 failed
  - `notification.test.js`: 15 passed, 0 failed
  - `ai.test.js`: 18 passed, 0 failed
  - `ai.chat.test.js`: 19 passed, 0 failed
  - `schemeIntegration.test.js`: 12 passed, 0 failed
  - `googleAuth.test.js`: 17 passed, 0 failed
  - `passwordReset.test.js`: 16 passed, 0 failed
  - `mobileCorsAndHealth.test.js`: 6 passed, 0 failed
  - `securityAndIntegrity.test.js`: 8 passed, 0 failed
  - `otpAndAccountDelete.test.js`: **13 passed, 0 failed**
  - `emailBrandingAndDeliverability.test.js`: 7 passed, 0 failed
  - `eligibilityIntegration.test.js`: 5 passed, 0 failed
  - `aiEndToEnd.test.js`: 11 passed, 0 failed
  - `phase5Migration.test.js`: 7 passed, 0 failed
- **Frontend Unit Tests (3 scripts): `28 passed, 0 failed`**
  - `schemeRecommendations.test.mjs`: 13 passed, 0 failed
  - `authHelpers.test.mjs`: 6 passed, 0 failed
  - `mobileApiAndAuth.test.mjs`: **9 passed, 0 failed**
- **Frontend ESLint & Production Build:** `npm run lint` (`0` errors, `0` warnings); `vite build` (`vite v8.4.5`, `1.74s`, exit `0`).

---

## 2. Targeted Security & Regression Coverage (`otpAndAccountDelete.test.js` & Browser)

| Security / Functional Case | Test Coverage | Result |
| --- | --- | --- |
| Official email on Help & Support pages | Browser DOM check across `/help`, `/about`, `/contact`, `/privacy`, `/terms`, `/cookies` + source grep (`0` hits for old email) | **PASS** |
| Password-based deletion & wrong-password rejection | `otpAndAccountDelete.test.js` #9 + Settings browser E2E (`401` keeps dialog open) | **PASS** |
| Google-only email-only bypass rejected (`400 REAUTH_REQUIRED`) | `otpAndAccountDelete.test.js` #10 | **PASS** |
| Google expired / invalid ID token rejected (`401 INVALID_GOOGLE_REAUTH`) | `otpAndAccountDelete.test.js` #10 + `mobileApiAndAuth.test.mjs` #9 (no auto-logout) | **PASS** |
| Google account `sub` / email mismatch rejected (`403 GOOGLE_ACCOUNT_MISMATCH`) | `otpAndAccountDelete.test.js` #10 | **PASS** |
| Valid matching Google token + `"DELETE"` deletes all records | `otpAndAccountDelete.test.js` #10 | **PASS** |
| Atomic deletion rollback on simulated failure (`hookBeforeUserDelete`) | `otpAndAccountDelete.test.js` #12 — `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true` fails closed with `503 TRANSACTION_REQUIRED` on standalone topology; best-effort compensated rollback restores all 7 collections on simulated failure (true ACID atomicity requires MongoDB Replica Set / Atlas transactions) | **PASS** |
| Full cascade cleanup across all 7 collections (zero orphans) | `otpAndAccountDelete.test.js` #9 & #12 | **PASS** |
| HMAC-SHA-256 OTP (`v2:` format, wrong/expired/reused/resend/lockout) | `otpAndAccountDelete.test.js` #4–#7 | **PASS** |
| Missing `OTP_HASH_SECRET` fails closed (`503 OTP_CONFIG_ERROR`) | `otpAndAccountDelete.test.js` #13 | **PASS** |
| Legacy unkeyed OTP hash invalidated safely (`400` + `$unset`) | `otpAndAccountDelete.test.js` #13 | **PASS** |
| Backward compatibility (legacy users, verified users, Google OAuth, Forgot/Reset Password) | `otpAndAccountDelete.test.js` #8 & #11, `googleAuth.test.js`, `passwordReset.test.js` | **PASS** |

---

## 3. Remaining Manual Verification Requirements

- **Live External Google OAuth UI Check on Settings Delete Account:** Interactive Google Identity Services popup/token issuance on `/settings` requires a live Google Cloud Client ID and authorized HTTPS origin (`Settings.jsx` Google-only UI was verified at build/ESLint level and `401` handling in unit tests, while live Google popup was blocked in the local sandbox browser).
- **Live Gmail SMTP Delivery (`claimit.india@gmail.com`):** Real inbox vs spam placement requires live `SMTP_*` + `OTP_HASH_SECRET` in `ClaimIt Test/.env` (`ENV_EXISTS=False` in current workspace).
- **Real Atlas Replica Set Transaction Execution:** Standalone local `mongod` (`127.0.0.1:27017`) does not run a replica set, so local rollback tests exercised the snapshot-compensated rollback path automatically; native MongoDB `session.withTransaction` executes automatically on Atlas replica sets (`hello.setName` detected).
