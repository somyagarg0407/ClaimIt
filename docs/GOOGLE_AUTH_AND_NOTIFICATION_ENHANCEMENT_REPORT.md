# ClaimIt — Google OAuth Authentication Fix & Scheme Deadline Notification Enhancement Report

**Date:** 2026-12-22  
**Workspace:** `E:\ClaimIt AG`  

---

## A. Google Authentication (Part 1)

### 1. Root Cause
Both `Login.jsx` and `Register.jsx` called the exact same `loginWithGoogle(credential)` handler hitting `POST /api/auth/google`, and `linkOrCreateGoogleUser()` always auto-created a new Google user whenever an incoming verified Google email did not match an existing ClaimIt account. As a result, choosing an unregistered Gmail on the **Login** page silently created a new account instead of rejecting the login attempt and guiding the user to Register.

### 2. Files Modified (Part 1)
- [auth.controller.js](file:///e:/ClaimIt%20AG/back/src/controllers/auth.controller.js) — Added mode-aware `resolveGoogleUserAccount({ ..., mode })` (lines 910–978), `VALID_GOOGLE_AUTH_MODES` (`"login"`, `"register"`), `fixedMode`-enforced `googleLoginAuth` (`/auth/google/login`) and `googleRegisterAuth` (`/auth/google/register`) so request-body `mode` cannot override explicit endpoints, updated `createGoogleAuthHandler()`, and backward-compatible `linkOrCreateGoogleUser()`.
- [auth.routes.js](file:///e:/ClaimIt%20AG/back/src/routes/auth.routes.js) — Mounted explicit `POST /api/auth/google/login` and `POST /api/auth/google/register` alongside `POST /api/auth/google` (which accepts `mode: "login" | "register"`).
- [AuthContext.jsx](file:///e:/ClaimIt%20AG/front/src/context/AuthContext.jsx) — Split `authenticateWithGoogle(credential, mode)` into `loginWithGoogle(credential)` (`mode: "login"`) and `registerWithGoogle(credential)` (`mode: "register"`).
- [Login.jsx](file:///e:/ClaimIt%20AG/front/src/pages/Login.jsx) — Detects `ACCOUNT_NOT_FOUND` on Google login, displays `"No account found with this Google email. Please register first."`, and renders a direct `Create an Account` (`/register`) navigation pill inside the alert.
- [Register.jsx](file:///e:/ClaimIt%20AG/front/src/pages/Register.jsx) — Switched Google button handler to `registerWithGoogle(credential)` with distinct toast feedback for new vs existing accounts.
- [googleAuth.test.js](file:///e:/ClaimIt%20AG/back/src/scripts/googleAuth.test.js) & [mobileApiAndAuth.test.mjs](file:///e:/ClaimIt%20AG/front/src/lib/mobileApiAndAuth.test.mjs) — Added automated backend and frontend tests for separated Google Login vs Registration behavior.

### 3. Login vs Registration Behaviour
- **Google Login (`mode: "login"` / `/api/auth/google/login`):**
  1. Verifies Google ID token signature, audience, issuer, expiry, and `email_verified === true` on the backend (`verifyGoogleCredential`).
  2. Searches for an existing ClaimIt account by `googleId` or verified `email`.
  3. If found: links/authenticates through `linkExistingAccountWithGoogle()` (applying SEC-01 rules for unverified accounts or `"both"` linking for verified local accounts) and returns a signed JWT.
  4. If **not found**: returns HTTP `404` with `code: "ACCOUNT_NOT_FOUND"`, message `"No account found with this Google email. Please register first."`, creates **no** DB user, and issues **no** JWT. On the frontend, `Login.jsx` displays the exact prompt with a one-click `Create an Account` link to `/register`.
- **Google Registration (`mode: "register"` / `/api/auth/google/register`):**
  1. Verifies Google ID token on the backend.
  2. If unregistered: creates a verified `"google"` account (`emailVerified: true`, no local password), marks `isNewUser: true`, and returns a ClaimIt JWT.
  3. If email already exists: delegates safely to `linkExistingAccountWithGoogle()` (never creating duplicate accounts), handling `E11000` concurrency races cleanly.

### 4. Security Measures Preserved (`SEC-01` & Fail-Closed Guarantees)
- Unverified/OTP-pending local accounts (`emailVerified !== true || registrationOtpPending === true`) stripped of local `password`, reset/OTP/verification tokens, converted to `authProvider: "google"`, and `tokenVersion` incremented on **both** `mode: "login"` and `mode: "register"`.
- Verified local accounts retain bcrypt passwords (`authProvider: "both"`).
- `isVerifiedAndLinkedToGoogle()` and the `409 GOOGLE_LINK_CONFLICT` retry-exhaustion guard remain enforced before `signAuthToken()` is ever called.
- `409 GOOGLE_ACCOUNT_MISMATCH` remains enforced on conflicting Google subjects.
- Invalid `mode` strings reject with `400 INVALID_AUTH_MODE`.

### 5. Part 1 Tests Executed & Results
- `back/src/scripts/googleAuth.test.js`: **23 passed, 0 failed** (covers unregistered login `404 ACCOUNT_NOT_FOUND`, registration & post-reg login, verified linking on `mode: "login"`, duplicate email handling, concurrency, `409 GOOGLE_ACCOUNT_MISMATCH`, `SEC-01` pre-hijacking, `E11000` race recovery, `SEC-01` retry guard).
- `front/src/lib/mobileApiAndAuth.test.mjs`: **10 passed, 0 failed** (covers `404 ACCOUNT_NOT_FOUND` message preservation and verifying `AUTH_EXPIRED_EVENT` is not triggered).

---

## B. Scheme Deadline Notification Enhancement (Part 2)

### 1. Existing Functionality Reused
- **Models:** `Notification` (`{ user: 1, dedupeKey: 1 }` unique index), `EmailDelivery` (`{ user: 1, dedupeKey: 1 }` unique index), `SchedulerLock`, `Claim`, `SavedScheme`, `User.notificationPreferences`.
- **Services & Templates:** `notification.service.js` (`dispatchNotification`, `attemptEmailDelivery`, `processPendingEmailRetries`), `email.service.js` (Nodemailer), `emailTemplates.js` (`buildNotificationEmail` with ClaimIt `#17645F` branding), `scheduler.service.js` (`node-cron` at `08:00` / `09:30` IST + `*/2 * * * *` email retry sweep).

### 2. New Functionality Implemented
- Added **14, 7, 3, and 1-day** verified deadline milestones (`DEADLINE_MILESTONE_DAYS = new Set([14, 7, 3, 1])`) with downtime catch-up guarded by tracking start date (`resolveDeadlineMilestone`).
- Unified audience builder (`collectDeadlineAudienceByScheme`) covering **both `SavedScheme` (My Schemes) and active `Claim` (My Claims)** without duplicates.
- Added pending document counts from `Claim.documents` in deadline reminders when documents remain `Not Prepared`, while omitting pending-document prompts when all documents are `Submitted` or when the user only saved the scheme without starting a claim.
- Added `notifyDeadlineExtended()` and `applyVerifiedSchemeDeadlineUpdate()` + `runDeadlineExtensionSweep()` for verified deadline extension notifications.
- Updated `dispatchNotification()` so email-only preference skips (`inApp: false, email: true`) return `{ duplicate: true, skipped: true }` when `EmailDelivery` hits `11000`.
- Updated `front/src/lib/notifications.js` copy from `"7, 3, and 1 day"` to `"14, 7, 3, and 1 day before verified scheme deadlines, plus deadline extension notices for saved and tracked schemes."`

### 3. Deadline Reminder Logic & Integration Matrix
| User Relationship | Notification Behaviour | Link (`actionUrl`) |
| --- | --- | --- |
| Discover only (neither `SavedScheme` nor `Claim`) | **No notification** | — |
| `SavedScheme` only (My Schemes) | Deadline reminder (`14/7/3/1d`); no checklist pending-doc prompt | `/schemes/:schemeId` |
| Active `Claim` only (My Claims) | Application + pending document count reminder (`14/7/3/1d`) | `/my-claims/:claimId` |
| Both `SavedScheme` and active `Claim` | **One consolidated reminder** using Claim context | `/my-claims/:claimId` |
| Terminal / submitted `Claim` ONLY (`Application Submitted`, `Under Review`, `Approved`, `Rejected` without `SavedScheme`) | **No notification** (terminal claim alerts suppressed) | — |
| `SavedScheme` + Terminal `Claim` (`Approved`, `Rejected`, `Under Review`, etc.) | **Saved-scheme deadline reminder** (`/schemes/:schemeId`), without claim-specific document checklist text | `/schemes/:schemeId` |
| Removed `SavedScheme` (no active `Claim`) | Stops receiving future reminders | — |

### 4. Deduplication Mechanism
- Unified `dedupeKey` format (`buildDeadlineDedupeKey`):
  `deadline:<userId>:<schemeId>:<deadlineType>:<milestoneDays>d:<YYYY-MM-DD>`
- Enforced at the MongoDB unique index level on **both** `Notification` (`{ user: 1, dedupeKey: 1 }`) and `EmailDelivery` (`{ user: 1, dedupeKey: 1 }`), guaranteeing zero duplicate in-app alerts or emails across `SavedScheme`, `Claim`, and repeated/concurrent scheduler runs.
- Extension alerts use `deadline-extended:<userId>:<schemeId>:<prevDate>-><newDate>`.
- Concurrent scheduler ticks remain guarded by `SchedulerLock` (`acquireJobLock`).

### 5. Deadline Verification Mechanism & Schema Changes
- Extended `Scheme.model.js` `application` subdocument with optional, backward-compatible governance fields:
  - `deadlineType`: `"fixed" | "rolling" | "seasonal" | "unknown"` (default `"unknown"`)
  - `deadlineVerified`: `Boolean` (default `false`)
  - `deadlineSource`: `String`
  - `deadlineLastCheckedAt`: `Date`
  - `previousEndDate`: `Date`
  - `deadlineUpdatedAt`: `Date`
- `isVerifiedSchemeDeadline()` rejects schemes unless `application.status !== "Closed"`, `application.deadlineType` is not `"rolling"`/`"seasonal"`, `application.deadlineVerified === true`, `sourceVerification.verificationStatus` is not `"needs_review"`/`"incomplete"`/`"unverified"`, and `endDate` is a valid non-expired `Date`. Legacy synthetic `2027` dates without `deadlineVerified: true` remain safely excluded from alerts.

### 6. Notification Preference Handling & Scheduler Improvements
- In-app creation and email queuing strictly honor `User.notificationPreferences.deadlineReminders.inApp` and `.email` (plus `user.emailVerified === true` for emails).
- Scheduler queries verified non-closed fixed-deadline candidate `Scheme` IDs first, then batch-fetches scoped `Claim`, `SavedScheme`, and `User` documents—eliminating N+1 queries and ignoring Discover-only/unverified schemes.
- `startNotificationSchedulers()` supports non-blocking startup catch-up outside test mode (`runStartupCatchUp = process.env.NODE_ENV !== "test"`), pairing with `resolveDeadlineMilestone` + `SchedulerLock` + `dedupeKey` for sleeping-host resilience.

### 7. Files Modified (Part 2)
- [Scheme.model.js](file:///e:/ClaimIt%20AG/back/src/models/Scheme.model.js)
- [notification.service.js](file:///e:/ClaimIt%20AG/back/src/services/notification.service.js)
- [scheduler.service.js](file:///e:/ClaimIt%20AG/back/src/services/scheduler.service.js)
- [notifications.js](file:///e:/ClaimIt%20AG/front/src/lib/notifications.js)
- [notification.test.js](file:///e:/ClaimIt%20AG/back/src/scripts/notification.test.js)

---

## C. Testing Results (Executed After Final Edits)

### 1. Individual & Complete Backend Test Suite (`cd back && npm test`)
All **12** backend test scripts ran sequentially against local MongoDB (`127.0.0.1:27017`) using mocked Google claims and mocked Nodemailer transport — **219 passed, 0 failed** (Exit Code `0`):
- `eligibility.test.js`: **62 passed, 0 failed**
- `claim.test.js`: **19 passed, 0 failed**
- `notification.test.js`: **16 passed, 0 failed** *(includes comprehensive Requirement 2.12 enhanced deadline suite + explicit invalid-date unit check)*
- `ai.test.js`: **18 passed, 0 failed**
- `ai.chat.test.js`: **19 passed, 0 failed**
- `schemeIntegration.test.js`: **12 passed, 0 failed**
- `googleAuth.test.js`: **23 passed, 0 failed**
- `passwordReset.test.js`: **16 passed, 0 failed**
- `mobileCorsAndHealth.test.js`: **6 passed, 0 failed**
- `securityAndIntegrity.test.js`: **8 passed, 0 failed**
- `otpAndAccountDelete.test.js`: **13 passed, 0 failed**
- `emailBrandingAndDeliverability.test.js`: **7 passed, 0 failed**

### 2. Frontend Tests, Lint & Build (`cd front`)
- `node src/lib/mobileApiAndAuth.test.mjs`: **10 passed, 0 failed**
- `node src/lib/authHelpers.test.mjs`: **6 passed, 0 failed**
- `node src/lib/schemeRecommendations.test.mjs`: **13 passed, 0 failed**
- `npm run lint`: **0 errors, 0 warnings**
- `npm run build` (`vite build`): **Passed (`built in 2.40s`)**

### 3. Failed Tests
- None (**0 failed** across all executed backend and frontend checks).

### 4. Known Limitations
- Automated tests used mocked Google ID tokens and mocked SMTP transport (`setTransporterForTesting`), without triggering live Google OAuth popups or sending external emails.
- Live MongoDB scheme records do not automatically fetch external government circulars on their own; automatic deadline extensions fire when verified scheme deadlines are updated via `applyVerifiedSchemeDeadlineUpdate()` or database sync scripts populating `previousEndDate`, `deadlineUpdatedAt`, and `deadlineVerified: true`.
- Existing database schemes that have legitimate fixed closing dates must have `application.deadlineVerified: true` and `application.deadlineType: "fixed"` set during curated data updates before automated deadline reminders fire for them (intentional safeguard to prevent false alerts on synthetic baseline dates).

---

## D. Manual Testing Instructions (In `ClaimIt Test`)

1. **Google Login with an existing account:**
   - Open `/login`, click **Continue with Google**, select an email already registered in MongoDB.
   - Expected: Signed in cleanly, redirected to home/intended page, JWT stored.
2. **Google Login with an unregistered account:**
   - Open `/login`, click **Continue with Google**, select a Gmail address not present in MongoDB.
   - Expected: Login rejected (`404 ACCOUNT_NOT_FOUND`), no account created, error banner shows `"No account found with this Google email. Please register first."` plus a working `Create an Account` button linking to `/register`.
3. **Google Registration with an unregistered account:**
   - Navigate to `/register`, click **Sign up with Google**, select that same Gmail address.
   - Expected: New verified `"google"` account created and logged in cleanly (`"Account created with Google"`). Subsequent **Continue with Google** on `/login` now succeeds.
4. **Deadline notification for a saved scheme:**
   - Bookmark a scheme in Discover/Scheme Details (do not start a Claim) whose MongoDB `application.deadlineType = "fixed"`, `application.deadlineVerified = true`, `sourceVerification.verificationStatus = "verified"`, and `application.endDate` is `14`, `7`, `3`, or `1` days away (IST). Run `runDeadlineRemindersJob()` or wait for `08:00` IST.
   - Expected: One `"Application Deadline Approaching"` notification in `/notifications` linking to `/schemes/<id>` (and email delivered if verified + `deadlineReminders.email = true`), with no pending-document message.
5. **Deadline notification for a claimed scheme:**
   - Click **Start Tracking** on that scheme (`Planning to Apply`) with unprepared documents, clear test `Notification`/`EmailDelivery` or advance to next milestone (`3`d / `1`d), and run scheduler.
   - Expected: Notification mentions exact pending document count and links directly to `/my-claims/<claimId>`.
6. **No duplicate notification when present in both My Schemes and My Claims:**
   - Ensure the scheme is both saved in `SavedScheme` and tracked in an active `Claim`, then execute `runDeadlineRemindersJob()` twice.
   - Expected: Only **1** consolidated in-app notification and **1** email exist for that user/scheme/milestone/date.
7. **Email and in-app notification preferences:**
   - Toggle `Deadline Reminders` -> **Email** off (or **In-App** off) on `/settings`, trigger a new milestone reminder (`Notification` / `EmailDelivery` test or fresh scheme), and verify disabled channels remain silent while enabled channels continue working.

---

## E. Final Status

- **Task 1 — Google OAuth Authentication Fix (Login vs Registration + SEC-01 Preservation):** **Completed**
- **Task 2 — Complete Scheme Deadline Notification Enhancement:** **Completed**
