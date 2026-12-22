# ClaimIt — Phase 06 Security Vulnerability Remediation Report
## SEC-01: Google OAuth Account Pre-Hijacking via Preserved Unverified Local Password

**Date:** 2026-12-22  
**Remediation Scope:** Exclusively `SEC-01` (`CLAIMIT_FULL_SECURITY_AUDIT.md`)  
**Target Workspace:** `E:\ClaimIt AG`

---

## A. Vulnerability Summary

- **Original Vulnerability (`SEC-01` — High):** An attacker could pre-register a victim's email address on ClaimIt (`POST /api/auth/register`) with an attacker-chosen password, creating an unverified OTP-pending local account (`emailVerified: false`, `registrationOtpPending: true`). When the legitimate email owner later authenticated using Google Sign-In (`POST /api/auth/google`), `linkOrCreateGoogleUser()` marked the account verified (`emailVerified: true`, `registrationOtpPending: false`) and set `authProvider = "both"` **without clearing the attacker-seeded password hash**.
- **Root Cause:** Both the primary email-lookup linking path (`auth.controller.js`) and the duplicate-key (`E11000`) concurrent-race recovery path failed to distinguish between:
  1. An **unverified / pending** account (`emailVerified !== true || registrationOtpPending === true`) where email ownership had never been established before Google sign-in, and
  2. An **already verified** local account (`emailVerified === true && registrationOtpPending !== true`) legitimately connecting Google authentication.
- **Security Impact:** Complete post-onboarding account takeover. The attacker could authenticate via `POST /api/auth/login` with their pre-seeded password after the victim began using ClaimIt through Google, accessing profile data, saved schemes, claims, notifications, AI chat history, and password-verified account deletion.

---

## B. Files Modified

| File Path | Exact Changes | Reason for Modification |
| --- | --- | --- |
| `back/src/controllers/auth.controller.js` | Extracted shared atomic helper `linkExistingAccountWithGoogle()` (lines 747–906), fail-closed state verification helper `isVerifiedAndLinkedToGoogle()` (lines 730–738), and conflict error helper `createGoogleLinkConflictError()` (lines 740–745), routing all three lookup/recovery branches of `linkOrCreateGoogleUser()` (lines 908–951) through it (`googleId` lookup, `email` lookup, and `E11000` race recovery). | Enforce deterministic, race-safe separation between unverified/pending accounts (strip pre-seeded password, set `authProvider = "google"`, `$inc` `tokenVersion`, clear OTP/verification/reset tokens) and already-verified local accounts (preserve password, link `"both"`), and ensure exhausted retries fail closed (`409 GOOGLE_LINK_CONFLICT`) rather than returning an unlinked or unconfirmed user. |
| `back/src/scripts/googleAuth.test.js` | Added explicit password & `tokenVersion` preservation checks on verified account linking; added automated regression tests `SEC-01 (TEST 1 & 2)`, `SEC-01 (TEST 5a)`, `SEC-01 (TEST 5b)`, and `SEC-01 (Retry Guard)` covering primary pre-hijacking, attacker login rejection, `tokenVersion` invalidation, deterministic `E11000` duplicate-key race recovery, concurrent Google requests over an unverified account, and repeated conditional update failure exhaustion. | Validate primary attack mitigation, old-password rejection, verified linking compatibility, MongoDB race-condition safety, and fail-closed error handling using mocked Google ID token verification. |
| `back/src/scripts/otpAndAccountDelete.test.js` | Updated Test 11 (lines 751–770) so Google linking over an OTP-pending account asserts `authProvider === "google"`, `password === undefined`, `tokenVersion === 2` (`+1` from `resetPassword`, `+1` from `SEC-01`), and rejected local-password login (`401`) rather than the prior insecure `"both"` assumption. | Align existing Phase 03 OTP + reset integration test with the hardened SEC-01 requirement that pending unverified accounts never retain local passwords on Google linking. |

*(No frontend files, `.env` files, dependencies, schemas, or other Phase 06 items such as `SEC-02`/`SEC-03` were modified.)*

---

## C. Remediation Details

1. **Unverified / Pending Account Password Removal:**
   - Inside `linkExistingAccountWithGoogle()` ([auth.controller.js](file:///e:/ClaimIt%20AG/back/src/controllers/auth.controller.js#L753-L813)), any existing account where `currentUser.emailVerified !== true || currentUser.registrationOtpPending === true` enters an atomic `User.findOneAndUpdate(...)` transition filtered by `_id` plus unverified/pending and non-conflicting-`googleId` preconditions.
   - Using MongoDB `$unset`, it permanently removes `password` (compatible with `User.model.js`, where `password` is only required when `this.authProvider === "local"`), alongside `registrationOtpHash`, `registrationOtpExpiresAt`, `registrationOtpLastSentAt`, `emailVerificationTokenHash`, `emailVerificationExpiresAt`, `passwordResetTokenHash`, and `passwordResetExpiresAt`.
   - It sets `googleId`, `authProvider: "google"`, `emailVerified: true`, `registrationOtpPending: false`, `registrationOtpAttempts: 0`.
2. **Verified Local Account Preservation (`Case B`):**
   - When `currentUser.emailVerified === true && currentUser.registrationOtpPending !== true`, `linkExistingAccountWithGoogle()` ([auth.controller.js](file:///e:/ClaimIt%20AG/back/src/controllers/auth.controller.js#L832-L870)) executes an atomic conditional update matching `emailVerified: true` and `registrationOtpPending: { $ne: true }`.
   - It links `googleId`, sets `authProvider` to `"both"` (when `currentUser.password` exists) or `"google"`, preserves the existing bcrypt `password` hash intact, and leaves `tokenVersion` untouched.
3. **New Google-Only Accounts (`Case C`):**
   - `User.create()` ([auth.controller.js](file:///e:/ClaimIt%20AG/back/src/controllers/auth.controller.js#L895-L902)) creates accounts with `authProvider: "google"`, `emailVerified: true`, `googleId`, and no `password` field.
4. **Concurrent Registration / Google Sign-In Race Handling & Fail-Closed Retry Guard:**
   - Both the `User.findOne({ googleId })` branch, the `User.findOne({ email })` branch, and the `err.code === 11000` recovery branch inside `linkOrCreateGoogleUser()` delegate to the single shared helper `linkExistingAccountWithGoogle()`.
   - Because updates are conditional on verification state (`$or: [{ emailVerified: { $ne: true } }, { registrationOtpPending: true }]` vs `emailVerified: true, registrationOtpPending: { $ne: true }`) and re-read once if another concurrent request modified the document first, two concurrent Google logins will not double-increment `tokenVersion`, drop a legitimately verified password, or leave stale OTP/password state.
   - Every successful return inside `linkExistingAccountWithGoogle()` passes through `isVerifiedAndLinkedToGoogle(doc, googleId)` confirming `googleId === googleId`, `emailVerified === true`, `registrationOtpPending !== true`, and `authProvider` in `["google", "both"]`.
   - If the 2-attempt retry loop exhausts without confirming a valid linked state (or if `currentUser` is missing), the helper never falls back to returning `currentUser`; it checks for a concurrent `GOOGLE_ACCOUNT_MISMATCH` (`409`) and otherwise throws `createGoogleLinkConflictError()` (`409 GOOGLE_LINK_CONFLICT`), causing `createGoogleAuthHandler` to fail safely without issuing any JWT.
5. **`tokenVersion` Session Invalidation:**
   - Transitioning an unverified account to Google-only atomically executes `$inc: { tokenVersion: 1 }` and returns the updated document (`{ returnDocument: "after" }`).
   - `createGoogleAuthHandler` calls `signAuthToken(user._id, user.tokenVersion)` with the newly incremented version, while `auth.middleware.js` (`protect`) rejects any older JWT carrying a stale `tokenVersion` with `401 SESSION_INVALIDATED`.

---

## D. Regression Test Results

All backend test commands below were executed against local MongoDB (`127.0.0.1:27017`) using mocked Google ID token claims and mocked SMTP transport (`emailService.setTransporterForTesting`), with zero failures.

| Test | Expected Result | Actual Result | Status |
| --- | --- | --- | --- |
| Primary pre-hijacking scenario (`SEC-01 TEST 1`) | Unverified pending password removed, `authProvider` becomes `"google"`, `emailVerified: true`, `registrationOtpPending: false`, `tokenVersion` incremented, old JWT rejected (`401 SESSION_INVALIDATED`), OTP/reset hashes cleared, new Google JWT accesses `/users/me` | `dbAfter.password === undefined`, `authProvider === "google"`, `tokenVersion === 1`, old `v0` JWT rejected with `401 SESSION_INVALIDATED`, new JWT returned `200` on `/users/me`, `user.hasPassword === false` | **PASS** |
| Attacker old-password login (`SEC-01 TEST 2`) | Rejected (`401`), no JWT issued; legitimate Google sign-in continues working | `POST /api/auth/login` with attacker password returned `401` (`token: undefined`); `POST /api/auth/google` returned `200` | **PASS** |
| Verified local account linking (`googleAuth.test.js` TEST 8 & 9 & 3) | Password hash preserved, `authProvider === "both"`, `tokenVersion` unchanged (`0`), password login still succeeds | Linked verified user kept bcrypt `password`, `authProvider === "both"`, `tokenVersion === 0`, subsequent local password login returned `200` | **PASS** |
| New Google-only account (`googleAuth.test.js` TEST 1) | Created with `googleId`, `emailVerified: true`, `authProvider: "google"`, no local password | Account created with `authProvider: "google"`, `dbUser.password === undefined`, protected routes `/auth/me` & `/users/me` returned `200` | **PASS** |
| Concurrent registration / E11000 race (`SEC-01 TEST 5a`, `TEST 5b`, `Concurrency`) | E11000 duplicate-key recovery and parallel Google requests leave single consistent password-free `"google"` account (`tokenVersion: 1`) | Forced `E11000` recovery stripped password (`authProvider: "google"`, `tokenVersion: 1`, `401` on old password); parallel `Promise.all` Google requests over unverified account both returned `200` with matching `_id`, `password === undefined`, `tokenVersion: 1` | **PASS** |
| Repeated conditional update failure (`SEC-01 Retry Guard`) | Exhausted retries reject safely with `409 GOOGLE_LINK_CONFLICT`, return no user/JWT, and leave DB unchanged | After 2 forced `findOneAndUpdate` `null` results, `/api/auth/google` returned `409 GOOGLE_LINK_CONFLICT` (`token === undefined`, `user === undefined`); `password`, `tokenVersion`, and `googleId` remained unmodified | **PASS** |
| Existing authentication & security suites (`test:google`, `test:otp-delete`, `test:password-reset`, `test:security`) | Google ID mismatch (`409`), invalid/expired/unverified Google tokens rejected, OTP registration, password reset, security headers/NoSQL injection/input validation, and account deletion protections intact | Executed after final edit: `googleAuth.test.js` **21/21**, `otpAndAccountDelete.test.js` **13/13**, `passwordReset.test.js` **16/16**, `securityAndIntegrity.test.js` **8/8** (58 passed, 0 failed) | **PASS** |

---

## E. Remaining Limitations

- **Mocked External OAuth Verification:** Per security testing guidelines, Google OAuth tests verified `verifyGoogleCredential` and `createGoogleAuthHandler` using mocked ID token claims rather than live Google Identity Services browser popups against production OAuth clients.
- **Unmodified Unrelated Security Findings:** Other Phase 05 findings (`SEC-02` through `SEC-15`) remain intentionally untouched under Phase 06 strict single-issue scoping until approved for subsequent remediation steps.

---

## F. Final Security Assessment

**Assessment:** **FIXED** — implementation (including fail-closed retry-exhaustion handling) and all auth/security regression suites verified after final edit (`googleAuth.test.js` 21/21, `otpAndAccountDelete.test.js` 13/13, `passwordReset.test.js` 16/16, `securityAndIntegrity.test.js` 8/8).
