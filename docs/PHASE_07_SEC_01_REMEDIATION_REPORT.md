# ClaimIt — Phase 07, Mission 07.01 Security Remediation Report
## SEC-01: Google OAuth Identity Mismatch & Email-Change Verification Bypass

**Date:** 2026-12-23  
**Workspace:** `E:\ClaimIt AG`  
**Scope:** Mission 07.01 — SEC-01 Remediation only  

---

## 1. Root Cause

1. **`PUT /api/users/me` (`updateMyProfile`) mutated `user.email` immediately before verification:** Updating an email address overwrote `user.email`, set `emailVerified = false`, left `googleId` and `authProvider` unchanged, kept `tokenVersion` unrotated, and blocked the real owner of the requested email from registering locally (`409 User already exists`) or signing in with Google (`409 GOOGLE_ACCOUNT_MISMATCH`).
2. **`resolveGoogleUserAccount` matched `googleId` without email/verification consistency validation:** When a Google-linked account’s stored `email` differed from the incoming verified Google token’s email and `emailVerified !== true`, `linkExistingAccountWithGoogle` executed Case A (`isUnverifiedOrPending`) and marked the unrelated `user.email` as `emailVerified: true`.
3. **Whitespace-only `payload.sub` gap in `googleAuth.service.js`:** `verifyGoogleCredential` checked `!payload.sub || typeof payload.sub !== "string"` without rejecting whitespace-only strings before trimming.

---

## 2. Files Modified

| File Path | Summary of Change |
| --- | --- |
| [back/src/services/googleAuth.service.js](file:///e:/ClaimIt%20AG/back/src/services/googleAuth.service.js) | Reject missing, non-string, empty, or whitespace-only `payload.sub` (`401 MISSING_GOOGLE_SUBJECT`) and `payload.email` (`400 MISSING_GOOGLE_EMAIL`) prior to trimming. |
| [back/src/models/User.model.js](file:///e:/ClaimIt%20AG/back/src/models/User.model.js) | Added `googleEmail`, `pendingEmail`, `pendingEmailOtpHash`, `pendingEmailOtpExpiresAt`, `pendingEmailOtpAttempts`, and `pendingEmailOtpLastSentAt` (OTP fields `select: false`; `pendingEmail` intentionally non-unique). |
| [back/src/templates/emailTemplates.js](file:///e:/ClaimIt%20AG/back/src/templates/emailTemplates.js) | Extracted shared `buildOtpEmailContent` helper and added `buildEmailChangeOtpEmail`. |
| [back/src/controllers/auth.controller.js](file:///e:/ClaimIt%20AG/back/src/controllers/auth.controller.js) | Added `validateGoogleMatchConsistency` distinguishing verified email changes, unverified pending emails, and inconsistent Google identities across `googleId` lookup and `E11000` race recovery; enforced exact email match in `linkExistingAccountWithGoogle`; added `pendingEmail` to `serializeAuthUser`; exported shared OTP helpers. |
| [back/src/controllers/user.controller.js](file:///e:/ClaimIt%20AG/back/src/controllers/user.controller.js) | Staged email changes in `pendingEmail` + salted HMAC OTP (`PUT /api/users/me`) with SMTP-failure rollback (`buildProfileRestoreUpdate`), added `verifyEmailChangeOtp`, `resendEmailChangeOtp`, `cancelPendingEmailChange`, rate limiting, `tokenVersion` rotation on verified email swap, and `googleEmail`-aware Google re-auth in `deleteMyAccount`. |
| [back/src/routes/user.routes.js](file:///e:/ClaimIt%20AG/back/src/routes/user.routes.js) | Mounted protected, rate-limited `POST /me/email/verify-otp`, `POST /me/email/resend-otp`, and `DELETE /me/email/pending` routes plus `_rateLimitersForTesting`. |
| [back/src/scripts/googleAuth.test.js](file:///e:/ClaimIt%20AG/back/src/scripts/googleAuth.test.js) | Expanded suite from 23 to 29 tests covering whitespace `sub`/`email`, non-mocked `OAuth2Client` negative path, full email-change OTP flow (`Tests A–J`), mismatch rejections (`Test F`), concurrency/expiry/reuse/lockout (`Tests G & I`), Case B concurrency, and `app.js` route wiring. |
| [front/src/context/AuthContext.jsx](file:///e:/ClaimIt%20AG/front/src/context/AuthContext.jsx) | Added `applySessionUpdate` so verifying an email change updates the client token after server-side `tokenVersion` rotation. |
| [front/src/pages/Profile.jsx](file:///e:/ClaimIt%20AG/front/src/pages/Profile.jsx) | Added inline 6-digit OTP verification / resend / cancel controls rendered only when `pendingEmail` is active. |

*(No `.env` or `.env.example` files were created or modified, and no dependencies were added.)*

---

## 3. Automated Test Results

Executed against local MongoDB (`127.0.0.1:27017`):

- **Complete Backend Suite (`cd back && npm test` — all 18 suites):** **284 passed, 0 failed** (`exit code 0`):
  - `eligibility.test.js`: 62/62
  - `claim.test.js`: 19/19
  - `notification.test.js`: 16/16
  - `ai.test.js`: 18/18
  - `ai.chat.test.js`: 19/19
  - `schemeIntegration.test.js`: 12/12
  - `googleAuth.test.js` (SEC-01): **29/29**
  - `passwordReset.test.js`: 16/16
  - `mobileCorsAndHealth.test.js`: 6/6
  - `securityAndIntegrity.test.js`: 8/8
  - `otpAndAccountDelete.test.js`: 13/13
  - `emailBrandingAndDeliverability.test.js`: 7/7
  - `authRateLimit.test.js` (SEC-02): 8/8
  - `proxyIpRateLimit.test.js` (SEC-03): 7/7
  - `jwtRevocation.test.js` (SEC-04): 9/9
  - `securityHeadersAndCsp.test.js` (SEC-05): 10/10
  - `regexAndMalformedInput.test.js` (SEC-06): 13/13
  - `productionErrorHandling.test.js` (SEC-07): 12/12
- **Frontend Verification (`cd front`):**
  - `npm run lint`: **PASS** (0 errors, 0 warnings)
  - `npm run build`: **PASS** (`built in 1.94s`)
  - `node src/lib/authHelpers.test.mjs`: **14 passed, 0 failed**
  - `node src/lib/mobileApiAndAuth.test.mjs`: **10 passed, 0 failed**
  - `node src/lib/schemeRecommendations.test.mjs`: **13 passed, 0 failed**

---

## 4. Remaining Limitations & Manual Verification in `ClaimIt Test`

- `googleAuth.test.js` mocks `verifyFn` for valid Google tokens (using real `OAuth2Client.verifyIdToken` only on a malformed JWT negative test) and mocks Nodemailer via `emailService.setTransporterForTesting`.
- Frontend Profile OTP UI (`Profile.jsx`, `AuthContext.jsx`) was verified via ESLint and Vite build; live end-to-end browser testing with real `GOOGLE_CLIENT_ID` and SMTP remains for `ClaimIt Test`.
