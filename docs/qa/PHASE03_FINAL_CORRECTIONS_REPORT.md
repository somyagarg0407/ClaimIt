# ClaimIt Phase 03 — Final Corrections Report (`PHASE03_FINAL_CORRECTIONS_REPORT.md`)

**Date:** 2026-12-21  
**Workspace:** `E:\ClaimIt AG`  
**Status:** Corrections 1–3 Implemented & Verified. Phase 03 remains open pending review and merge approval.

---

## 1. Correction 1 — Replace Personal Support Email with Official ClaimIt Email

- Replaced `somyagarg0407@gmail.com` with `claimit.india@gmail.com` across all public ClaimIt support, legal, and fallback contact surfaces (`Help.jsx`, `Contact.jsx`, `About.jsx`, `CookiePolicy.jsx`, `PrivacyPolicy.jsx`, `TermsOfService.jsx`, and `back/src/controllers/contact.controller.js`).
- Preserved existing card layout, button styling, and `/contact` fallback behavior.
- Verification search confirmed `0` remaining occurrences of `somyagarg0407` across `front/src` and `back/src`.

---

## 2. Correction 2 — Secure Account Deletion (`back/src/controllers/user.controller.js`, `front/src/pages/Settings.jsx`, `front/src/lib/api.js`)

### A. Fresh Google OAuth Re-Authentication for Google-Only Users
- Removed insecure `confirmEmail`-only deletion bypass for accounts without a password.
- Updated `DELETE /api/users/me` (`createDeleteAccountHandler`):
  - Always requires typed `confirmText === "DELETE"`.
  - Password-enabled accounts (`local` / `both`) continue requiring valid current `password` verified with `bcrypt.compare`.
  - Google-only accounts (`!user.password`) now require a fresh `googleCredential` ID token verified via `verifyGoogleCredential` (signature, `accounts.google.com` issuer, `GOOGLE_CLIENT_ID` audience, expiration, `email_verified: true`), and enforce strict identity match: `verifiedGoogle.googleId === user.googleId` AND `verifiedGoogle.email === user.email` (returns `403 GOOGLE_ACCOUNT_MISMATCH` if mismatched, `401 INVALID_GOOGLE_REAUTH` if expired/invalid).
- Updated `Settings.jsx` Delete Account modal to require fresh Google Sign-In (`SocialLoginButton`) alongside `"DELETE"` for Google-only users, and updated `api.js` so `401 INVALID_GOOGLE_REAUTH` / `INVALID_PASSWORD` keep users inside the dialog displaying inline errors without logging them out prematurely.

### B. Account Deletion Transactions & Fallback Semantics (`user.controller.js`)
- Audited all 9 Mongoose models in `back/src/models/`: identified 7 user-owned collections (`Claim`, `SavedScheme`, `Notification`, `EmailDelivery`, `ChatMessage`, `Conversation`, `User`). `EmailDelivery` was added to cascade deletion so no delivery logs remain orphaned.
- Replaced parallel `Promise.all(...)` deletion with `deleteUserCascadeAtomic(userId)`:
  - **Transaction-capable MongoDB (`hello.setName || hello.msg === "isdbgrid"` — Atlas / Replica Set):** Runs all 7 deletions strictly inside `mongoose.startSession()` -> `session.withTransaction(...)` passing `{ session }` to every query. This provides **true ACID atomicity**: any failure aborts the entire transaction cleanly.
  - **Standalone non-transaction MongoDB (local dev/CI `mongod`):** Never silently falls back to unguarded partial `Promise.all`. Attempts **best-effort** snapshot-based compensating restoration on failure (`compensated` mode) — **this fallback does NOT guarantee atomicity** (for example, under concurrent writes, mid-rollback failure, or process crashes).
  - **Production Requirement (`REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true`):** **MANDATORY in production** (MongoDB Atlas / Replica Set). When set, standalone topologies without transaction support fail closed (`503 TRANSACTION_REQUIRED`) before deleting any data.

---

## 3. Correction 3 — Strengthen OTP Hash Protection (`back/src/controllers/auth.controller.js`, `back/.env.example`)

- Replaced unkeyed salted SHA-256 OTP hashing with **HMAC-SHA-256** (`v2:${salt}:${hmacHex}`) keyed by dedicated environment variable `OTP_HASH_SECRET` (`>= 16` chars required; `getOtpHashSecret()` fails closed with `503 OTP_CONFIG_ERROR` if missing or too short — never hardcoded).
- Uses constant-time comparison (`crypto.timingSafeEqual`), 6-digit CSPRNG OTP (`crypto.randomInt(100000, 1000000)`), 10-minute expiry, 60s resend cooldown, max 5 attempts, single-use atomic verification, and automatic invalidation of prior OTPs on resend.
- Legacy unkeyed OTP records (lacking `v2:` prefix) are safely invalidated (`$unset` hash & expiry) returning `400 INVALID_OTP` so affected pending accounts request a fresh OTP cleanly.
- Added `OTP_HASH_SECRET=` placeholder to `back/.env.example` (live `.env` untouched).

---

## 4. Environment Variables & Database Notes

- **Mandatory Production Environment Variables:**
  - `OTP_HASH_SECRET` — Required for HMAC-SHA-256 OTP hashing (`>= 16` chars, recommended 32+ random hex bytes, e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). Registration/OTP endpoints fail closed (`503 OTP_CONFIG_ERROR`) if missing.
  - `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true` — **MANDATORY for production** on MongoDB Atlas / Replica Sets to guarantee ACID transaction enforcement for account deletion and prevent non-transactional fallback (`503 TRANSACTION_REQUIRED` if transaction support is unavailable).
- **Database Changes:** None required (`EmailDelivery` deletion uses existing `user` index; pre-HMAC pending OTP records auto-invalidate safely on verification attempt).
