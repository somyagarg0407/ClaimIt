# ClaimIt Phase 03 — Modified Files Inventory (`PHASE03_MODIFIED_FILES.md`)

**Date:** 2026-12-21  
**Workspace:** `E:\ClaimIt AG`

---

## 1. Final Approved Phase 03 Delta Package (`claimit_phase03_final_approved_v2.zip`)

Contains the **20 source/config/test files** changed or added in this Final Corrections + Auth Single-Column Viewport pass plus the **6 QA/audit reports** (`27` forward-slash `/` entries total including `UPDATE_INSTRUCTIONS.md`):

### Backend (8 Files)
- `back/.env.example` — Documented `OTP_HASH_SECRET=` and `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true` (mandatory for production)
- `back/src/controllers/auth.controller.js` — HMAC-SHA-256 `v2:` OTP hashing using `OTP_HASH_SECRET`, fail-closed `503 OTP_CONFIG_ERROR`, legacy OTP invalidation
- `back/src/controllers/contact.controller.js` — Updated fallback email references to `claimit.india@gmail.com`
- `back/src/controllers/user.controller.js` — Fresh Google ID token re-authentication + MongoDB transaction cascade deletion across all 7 user-owned collections (`EmailDelivery` included), explicit best-effort wording on standalone fallback, and `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true` production guard
- `back/src/scripts/eligibilityIntegration.test.js` — Configured `OTP_HASH_SECRET` in test environment
- `back/src/scripts/googleAuth.test.js` — Configured `OTP_HASH_SECRET` in test environment
- `back/src/scripts/securityAndIntegrity.test.js` — Configured `OTP_HASH_SECRET` in test environment
- `back/src/scripts/otpAndAccountDelete.test.js` — Added Google re-auth deletion, atomic rollback, `EmailDelivery` cleanup, missing `OTP_HASH_SECRET`, and legacy OTP hash tests

### Frontend (12 Files)
- `front/src/components/shared/SocialLoginButton.jsx` — Added optional `size` prop (defaults to `"lg"`)
- `front/src/lib/api.js` — Preserved dialog state on `401 INVALID_GOOGLE_REAUTH` alongside `INVALID_PASSWORD`
- `front/src/lib/mobileApiAndAuth.test.mjs` — Added `INVALID_GOOGLE_REAUTH` 401 test
- `front/src/pages/About.jsx` — Replaced personal email with `claimit.india@gmail.com`
- `front/src/pages/Contact.jsx` — Replaced personal email with `claimit.india@gmail.com`
- `front/src/pages/CookiePolicy.jsx` — Replaced personal email with `claimit.india@gmail.com`
- `front/src/pages/Help.jsx` — Replaced personal email `mailto:` with `claimit.india@gmail.com`
- `front/src/pages/Login.jsx` — Fixed `Button` `size="default"` (`44px`) & compact `100vh` single-column spacing across `720p`–`1080p` and mobile
- `front/src/pages/PrivacyPolicy.jsx` — Replaced personal email with `claimit.india@gmail.com`
- `front/src/pages/Register.jsx` — Restored strict single vertical column layout (`max-w-md`), fixed `Button` `size="default"` (`44px`), and optimized `1280×720`+ vertical fit
- `front/src/pages/Settings.jsx` — Replaced email confirmation with `SocialLoginButton` fresh Google token re-auth for Google-only users
- `front/src/pages/TermsOfService.jsx` — Replaced personal email with `claimit.india@gmail.com`

### Documentation Reports (6 Reports + `UPDATE_INSTRUCTIONS.md`)
- `docs/qa/PHASE03_FINAL_CORRECTIONS_REPORT.md`
- `docs/qa/PHASE03_SECURITY_REGRESSION_REPORT.md`
- `docs/qa/PHASE03_MODIFIED_FILES.md`
- `docs/qa/AUTH_PAGES_LAYOUT_REPORT.md`
- `docs/qa/AUTH_PAGES_RESPONSIVE_TEST_RESULTS.md`
- `docs/qa/SCHEME_DEADLINE_NOTIFICATION_AUDIT.md`

---

## 2. Complete Cumulative Phase 03 File Set

All **59 code/config/test files** (`51` modified + `8` created since pre-Phase 03 checkpoint) plus all QA reports remain synchronized inside `E:\ClaimIt AG`.
