# ClaimIt — Scheme Deadline Reminder Feature: Existing Implementation Audit

**Audit Date:** 2026-12-21  
**Mode:** Strictly Read-Only Audit (zero code, schema, dependency, or database modifications performed)  
**Scope:** Backend (`back/src/`), Frontend (`front/src/`), Scheme Datasets (`back/src/data/`, `data-pipeline/output/phase5_final_60/`), and Deployment/Scheduler Configuration  

---

## 1. Executive Summary & Current Implementation Status

**Overall Status: PARTIALLY IMPLEMENTED (Core Infrastructure Present; Crucial Coverage & Data Gaps Exist)**

Contrary to assuming the feature does not exist, ClaimIt **already possesses a working notification, email delivery, preference, and `node-cron` scheduler foundation**—including an initial deadline-reminder job (`runDeadlineRemindersJob`) for **`7`, `3`, and `1` days before closing** on active **`Claim`** records.

However, the current implementation falls materially short of the complete Scheme Deadline Reminder specification:

1. **Missing `14`-day milestone:** `DEADLINE_MILESTONE_DAYS` is hardcoded to `new Set([7, 3, 1])` in `scheduler.service.js` (and frontend copy in `front/src/lib/notifications.js`).
2. **Ignores Bookmarked / Saved Schemes (`SavedScheme`):** The scheduler only queries `Claim` (`My Claims`), completely ignoring users who saved a scheme in `SavedScheme` (`My Schemes`) without clicking *Start Tracking*.
3. **No Pending-Document Count in Deadline Reminders:** Although `Claim.documents` is loaded by `runDeadlineRemindersJob()`, `notifyDeadlineApproaching()` sends a generic message without mentioning pending documents.
4. **No Deadline-Extension Detection or Notification:** No schema or service mechanism detects when `application.endDate` is extended or notifies affected users.
5. **Unreliable Deadline Data Across Schemes:** In the Phase 5.3 curated 60-scheme dataset (`final_60_schemes.json`), **52 of 60 schemes have no `endDate`**, and **6 of the 8 schemes that do have `endDate`** carry synthetic placeholder closing dates (`2027-03-31`, `2027-06-30`, `2027-12-31`) inherited from `schemes.baseline.json` on ongoing open-ended national schemes (e.g., PM-KISAN, PM-JAY, Mudra, e-Shram, APY, Sukanya Samriddhi), while `scheduler.service.js` has no `deadlineType` or `sourceVerification` guard to prevent false alerts.
6. **Sleeping-Backend Cron Risk:** `startNotificationSchedulers()` runs in-process `node-cron` at `08:00` IST (`"0 8 * * *"`). If the backend sleeps or restarts past `08:00` IST, the daily run is skipped and exact-day matching (`daysRemaining === 7/3/1`) misses that milestone permanently.

---

## 2. Relevant File Paths

### Backend
- `back/package.json` — Installed dependencies (`node-cron` `^4.6.0`, `nodemailer` `^10.6.6`, `mongoose` `^9.7.4`)
- `back/src/server.js` — Calls `startNotificationSchedulers()` after `app.listen()`
- `back/src/app.js` & `back/src/routes/index.routes.js` — Express mounting (`/api/notifications`, `/api/claims`, `/api/saved-schemes`, `/api/users`, `/api/schemes`)
- `back/src/models/Scheme.model.js` — `application` & `sourceVerification` schema definitions
- `back/src/models/SavedScheme.model.js` — User-to-Scheme bookmark link
- `back/src/models/Claim.model.js` — User-to-Scheme application tracking & `documents[]` checklist
- `back/src/models/Notification.model.js` — In-app notifications & `{ user: 1, dedupeKey: 1 }` unique index
- `back/src/models/EmailDelivery.model.js` — Persistent email queue/retry log & `{ user: 1, dedupeKey: 1 }` unique index
- `back/src/models/SchedulerLock.model.js` — MongoDB distributed cron lock
- `back/src/models/User.model.js` — `emailVerified` & `notificationPreferences`
- `back/src/constants/notification.constants.js` — Categories (`"Deadline Reminders"`, `"Document Reminders"`, etc.) & channel defaults
- `back/src/services/scheduler.service.js` — `runDeadlineRemindersJob`, `runFollowUpRemindersJob`, `runEmailRetrySweep`, `acquireJobLock`
- `back/src/services/notification.service.js` — `dispatchNotification`, `notifyDeadlineApproaching`, `notifyClaimStarted`, `notifyDocumentChecklistUpdated`, `attemptEmailDelivery`, `processPendingEmailRetries`
- `back/src/services/email.service.js` — Nodemailer SMTP wrapper (`sendMail`, `isEmailConfigured`)
- `back/src/templates/emailTemplates.js` — `buildNotificationEmail` (ClaimIt teal `#17645F` / warm ivory `#F3EEE8` HTML + plain-text)
- `back/src/controllers/savedScheme.controller.js` — Saved scheme CRUD *(Note: line 2 imports `../models/savedScheme.model` in lowercase vs actual file `SavedScheme.model.js`)*
- `back/src/controllers/claim.controller.js` — Claim & document checklist CRUD triggering event notifications
- `back/src/controllers/notification.controller.js` & `back/src/routes/notification.routes.js` — Notification APIs
- `back/src/controllers/user.controller.js` & `back/src/routes/user.routes.js` — `GET/PATCH /api/users/preferences`
- `back/src/controllers/scheme.controller.js` — Public scheme endpoints (read-only; no admin scheme-update endpoint)
- `back/src/scripts/seedSchemes.js` & `back/src/scripts/migratePhase5Final60.js` — Scheme seeding/migration utilities
- `back/src/scripts/notification.test.js` — Existing unit & integration tests (15 tests passing)

### Frontend
- `front/src/context/NotificationContext.jsx` — Unread count & recent notifications state (focus-refresh, no aggressive polling)
- `front/src/components/notifications/NotificationBell.jsx` — Navbar dropdown
- `front/src/pages/Notifications.jsx` — Notification Centre (`/notifications`)
- `front/src/pages/Settings.jsx` — Channel preferences UI (`deadlineReminders`, `documentReminders`, etc.)
- `front/src/lib/notifications.js` — Filter chips & preference row labels (currently states *"7, 3, and 1 day"*)
- `front/src/pages/MySchemes.jsx` & `front/src/components/shared/SavedSchemeCard.jsx` — Saved schemes UI
- `front/src/pages/ClaimTracker.jsx` & `front/src/components/shared/ClaimCard.jsx` — Claims & document checklist UI
- `front/src/lib/schemeNormalizer.js` & `front/src/components/schemes/SchemeDetailSections.jsx` — Displays `application.startDate` / `application.endDate` on scheme detail pages
- `front/src/lib/schemeRecommendations.js` — Client-side `evaluateAvailability()` (`hasKnownDeadline`, `isAnytimeOpen`, seasonal `processingTime` detection)

---

## 3. Existing Database Fields & Scheme Deadline Audit

### A. Schema Fields (`back/src/models/Scheme.model.js`)

| Field Path | Mongoose Type | Required / Enum | Purpose & Limitations |
| --- | --- | --- | --- |
| `application.startDate` | `Date` | Optional | Application opening date (`reviveDates()` converts seed ISO strings to `Date`) |
| `application.endDate` | `Date` | Optional | **Closing deadline field**. Stored as BSON `Date` in MongoDB (`String` ISO-8601 in JSON data files). Optional; omitted/null for open-ended schemes |
| `application.processingTime` | `String` | Optional | Free-text duration (occasionally embeds seasonal schedule text, e.g. `"Applications invited in April every year on NSP"`) |
| `application.status` | `String` | Required; `["Active", "Upcoming", "Closed"]` | Coarse lifecycle state |
| `sourceVerification.verificationStatus` | `String` | `["verified", "needs_review", "incomplete", "unverified"]` | Tracks overall scheme record verification—**not** deadline-specific verification |
| `sourceVerification.verifiedAt` | `Date` | Optional | Timestamp of overall scheme verification |
| `sourceVerification.lastVerifiedDate` | `Date` | Optional | Last source audit date |
| `sourceVerification.sourceUrl` / `mySchemeUrl` | `String` | Optional | Official source URL |

**Missing Schema Fields Needed for Production Deadline Governance:**
- No explicit deadline-nature field (e.g., `application.deadlineType`: `"fixed" | "rolling" | "seasonal" | "unknown"`).
- No deadline-specific verification flag/timestamp (`deadlineVerified`, `deadlineLastCheckedAt`).
- No deadline-extension history fields (`previousEndDate`, `deadlineUpdatedAt`).

### B. Actual Dataset Coverage & Reliability Analysis

> **Environment Note:** `back/.env` (`MONGO_URI`) is intentionally absent from this workspace, so live production MongoDB Atlas `schemes` records could **not** be queried directly (**CANNOT VERIFY** live DB overrides). All counts below were verified directly from the repository datasets used to seed/migrate the database.

| Dataset File | Total | `has startDate` | `has endDate` | Past `endDate` (vs `2026-12-21`) | `sourceVerification` Present |
| --- | --- | --- | --- | --- | --- |
| `back/src/data/schemes.baseline.json` (legacy seed) | 11 | 11 | 11 | 2 (`2026-08-31`, `2026-11-30`) | 0 |
| `back/src/data/schemes.normalized.json` (researched seed) | 7 | 1 | 0 | 0 | 0 (merged at seed time from `research.raw.json`) |
| `data-pipeline/output/phase5_final_60/final_60_schemes.json` (`mongooseRecord`, target 60 Active schemes) | **60** | **11** | **8** | **0** (all 8 are `2027`–`2030`) | **35 `verified`**, 25 `unverified` |

#### Actual Examples from Repository Datasets

1. **Legitimately Dated Scheme Tenure / Extension (`final_60_schemes.json`, `M02`):**
   ```json
   {
     "name": "PM SVANidhi",
     "application": {
       "startDate": "2020-06-01T00:00:00.000Z",
       "endDate": "2030-03-31T00:00:00.000Z",
       "processingTime": "20-30 days",
       "status": "Active"
     },
     "sourceVerification": {
       "verificationStatus": "verified",
       "lastVerifiedDate": "2026-12-18T00:00:00.000Z"
     }
   }
   ```
   *(Confirmed via `correctionHistory`: lending period extended from `2027-03-31` to `2030-03-31` per Union Cabinet approval.)*

2. **Synthetic / Unverified Placeholder `endDate` on Ongoing National Schemes (`final_60_schemes.json`, `A01`, `H01`, `M01`, `S01`, `S02`, `S03`):**
   ```json
   {
     "name": "Ayushman Bharat (PM-JAY)",
     "application": {
       "startDate": "2018-09-23T00:00:00.000Z",
       "endDate": "2027-12-31T00:00:00.000Z",
       "processingTime": "7-15 days",
       "status": "Active"
     },
     "sourceVerification": { "verificationStatus": "verified" }
   }
   ```
   **Critical Reliability Finding:** Six of the 8 `endDate` entries (`PM-JAY`, `PM Kisan Samman Nidhi`, `Pradhan Mantri Mudra Yojana`, `e-Shram`, `Sukanya Samriddhi Yojana`, `Atal Pension Yojana`) retain synthetic `2027-03-31` / `2027-06-30` / `2027-12-31` placeholder closing dates carried over from `schemes.baseline.json`, even though these schemes have rolling/ongoing enrollment. Because their overall `sourceVerification.verificationStatus` is `"verified"`, a scheduler cannot distinguish a genuine cutoff from a legacy baseline placeholder using current schema fields.

3. **Rolling / Open-Ended Scheme Without `endDate` (`final_60_schemes.json`, `E15`, `S05`, plus 50 others):**
   ```json
   {
     "name": "KALIA Scholarship (Krishi Vidya Nidhi Yojana)",
     "application": { "status": "Active" },
     "sourceVerification": {
       "verificationStatus": "verified",
       "lastVerifiedDate": "2026-12-18T00:00:00.000Z"
     }
   }
   ```
   And **1 seasonal scheme** (`E06` — `Lakshadweep Scholarship Scheme`) has `endDate: undefined` and stores `"Applications invited in April every year on NSP"` inside `application.processingTime` (a `String`).

4. **Frontend Visibility:** `GET /api/schemes` (`scheme.controller.js` line 537) only projects `_id name category estimatedBenefit description.shortDescription application.processingTime featured` (omitting `endDate`). Only `GET /api/schemes/:id` and `GET /api/eligibility` expose `application.endDate`.

---

## 4. User-Scheme Tracking Architecture

ClaimIt models user-scheme relationships in two separate collections:

1. **Bookmarked Schemes (`SavedScheme.model.js` -> collection `savedschemes`):**
   - Fields: `user` (`ObjectId`, ref `User`), `scheme` (`ObjectId`, ref `Scheme`), `timestamps`.
   - Unique index: `{ user: 1, scheme: 1 }`.
   - Populated by `GET /api/saved-schemes` with only `"name estimatedBenefit category application.status"` (deadline not selected).
   - **Used by deadline scheduler?** **NO.** `scheduler.service.js` does not import or query `SavedScheme`.
   - **Pre-existing Code Risk:** `back/src/controllers/savedScheme.controller.js` line 2 uses `require("../models/savedScheme.model")` (lowercase `s`), whereas the actual file is `SavedScheme.model.js` (uppercase `S`). Works on case-insensitive Windows, but will throw `MODULE_NOT_FOUND` on case-sensitive Linux deployments (`user.controller.js` uses the correct `../models/SavedScheme.model`).

2. **Tracked Applications (`Claim.model.js` -> collection `claims`):**
   - Fields: `user`, `scheme`, `status` (8 canonical statuses), `applicationId`, `documents[]`, `timeline[]`, `notes`, `timestamps`.
   - Unique index: `{ user: 1, scheme: 1 }`.
   - **Used by deadline scheduler?** **YES.** `runDeadlineRemindersJob()` queries `Claim.find({ status: { $in: ["Planning to Apply", "Preparing Documents", "Ready to Submit", "On Hold"] } })`, intentionally excluding `Application Submitted`, `Under Review`, `Approved`, and `Rejected`.

**Answer to "Can we identify every user tracking a particular scheme?"**
- Yes: `Claim.find({ scheme: schemeId, status: { $in: ACTIVE_TRACKING_STATUSES } })` identifies active applicants, and `SavedScheme.find({ scheme: schemeId })` identifies bookmarked users. Note that a user may have **both** a `SavedScheme` and a `Claim` for the same scheme (`MySchemes.jsx` supports saving and then clicking *Start Tracking* without deleting `SavedScheme`), so unioning both collections requires deduplication per `(userId, schemeId)`.

---

## 5. Existing Notification & Email Architecture

### A. In-App Notification Pipeline
- **Storage:** MongoDB `Notification` collection (`Notification.model.js`), indexed on `{ user: 1, dedupeKey: 1 }` (`unique: true`), `{ user: 1, isRead: 1, createdAt: -1 }`, and `{ user: 1, category: 1, createdAt: -1 }`.
- **Categories (`notification.constants.js`):** `"Document Reminders"`, `"Application Updates"`, `"Deadline Reminders"`, `"Follow-up Reminders"`, `"Important Actions"`, `"System Notifications"`.
- **Dispatcher (`notification.service.js -> dispatchNotification`):**
  - Loads user `fullName`, `email`, `emailVerified`, and merges `user.notificationPreferences` with defaults (`deadlineReminders: { inApp: true, email: true }`).
  - Inserts `Notification` if `channelPref.inApp === true`; catches MongoDB `11000` duplicate-key errors cleanly (`{ duplicate: true, skipped: true }`).
  - Exposes REST endpoints (`GET /api/notifications`, `GET /api/notifications/unread-count`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`, `DELETE /api/notifications/clear-read`, `DELETE /api/notifications/:id`).
- **Triggers:**
  - *User-action triggered* (`claim.controller.js`): `notifyClaimStarted`, `notifyDocumentChecklistUpdated`, `notifyClaimStatusChanged`.
  - *Scheduled* (`scheduler.service.js`): `notifyDeadlineApproaching`, `notifyFollowUpReminder`, `processPendingEmailRetries`.

### B. Email Notification Pipeline
- **Transport:** `back/src/services/email.service.js` (`nodemailer`) reusing the single SMTP transport configured via `EMAIL_PROVIDER`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`.
- **Template System:** `back/src/templates/emailTemplates.js -> buildNotificationEmail()` renders ClaimIt-branded (`#17645F` teal / `#F3EEE8` warm ivory) responsive table HTML + plain-text fallback + Settings preferences link + `reasonText`. Can immediately send deadline and document reminder emails with **zero need for a second email system**.
- **Gating & Retries (`dispatchNotification` + `EmailDelivery.model.js`):**
  - Email is queued **only** when `channelPref.email === true && user.email && user.emailVerified === true`.
  - Persists to `EmailDelivery` with unique index `{ user: 1, dedupeKey: 1 }` (`maxAttempts: 3`, exponential/stepped backoff via `RETRY_DELAYS_MS = [2m, 10m]` swept by `processPendingEmailRetries`).
- **User Preferences:** `User.model.js` + `GET/PATCH /api/users/preferences` + `front/src/pages/Settings.jsx` already expose independent `inApp` and `email` toggles for **Deadline Reminders** (`deadlineReminders`) and **Document Reminders** (`documentReminders`).

### C. My Claims & Pending Document Integration
- When a user starts tracking (`POST /api/claims`), `claim.controller.js` copies `scheme.requiredDocuments` into `claim.documents[]` with default `status: "Not Prepared"`.
- `notification.service.js` already implements `getPendingDocumentCount(documents)` (lines 17–19) and already generates `"Documents Pending"` notifications on `notifyClaimStarted` and `notifyClaimStatusChanged` (when entering `"Preparing Documents"`).
- However, `notifyDeadlineApproaching()` (`notification.service.js` lines 417–445) ignores `claim.documents` completely and links `actionUrl` to `/schemes/${scheme._id}` rather than `/my-claims/${claim._id}` (even though `trackerUrl` in email points to `/my-claims/${claim._id}`).

---

## 6. Existing Scheduler & Background-Job Status

- **Installed Package:** `node-cron` `^4.6.0` in `back/package.json`. (BullMQ / Agenda are not installed.)
- **Startup Registration:** `back/src/server.js` line 15 calls `startNotificationSchedulers()` inside `app.listen()`.
- **Registered Jobs (`back/src/services/scheduler.service.js`):**
  1. `deadline-reminders`: `"0 8 * * *"` (`SCHEDULER_TIMEZONE` = `process.env.SCHEDULER_TIMEZONE || "Asia/Kolkata"`), lock TTL 10 min (`SchedulerLock`).
  2. `followup-reminders`: `"30 9 * * *"` (`Asia/Kolkata`), lock TTL 10 min (`SchedulerLock`).
  3. `email-retry-sweep`: `"*/2 * * * *"`, lock TTL 90 sec (`SchedulerLock`).
- **Calendar Math & Safety:** `getDaysRemainingInZone()` calculates calendar-day differences in IST (`Asia/Kolkata`), skips invalid/past dates (`daysRemaining < 0`), and skips `scheme.application.status === "Closed"`.
- **Operational Weaknesses on Sleeping Hosting (e.g., Render Free / Railway):**
  - If the Node process sleeps through `08:00` IST or restarts at `08:05` IST, `node-cron` misses that day completely.
  - Because `runDeadlineRemindersJob()` checks exact set membership (`DEADLINE_MILESTONE_DAYS.has(daysRemaining)` for `{7, 3, 1}`), missing one day permanently drops that milestone reminder.
  - No HTTP cron trigger endpoint (e.g. for GitHub Actions / Render Cron / cron-job.org) or startup/activity catch-up exists.

---

## 7. Feature Gap Analysis

| Proposed Feature | Classification | Codebase Evidence & Exact Gaps |
| --- | --- | --- |
| **A1. Automatic deadline reminders: 7, 3, 1 days before** | **PARTIALLY IMPLEMENTED** | `scheduler.service.js` (`DEADLINE_MILESTONE_DAYS = new Set([7, 3, 1])`) + `notifyDeadlineApproaching` work for active `Claim` docs, **but** ignore `SavedScheme` users, lack `deadlineType`/verification filtering (risking false alerts on 6 synthetic `2027` baseline dates), and miss runs if backend sleeps at `08:00` IST. |
| **A2. Automatic deadline reminders: 14 days before** | **NOT IMPLEMENTED** | `14` is absent from `DEADLINE_MILESTONE_DAYS` (`scheduler.service.js:10`) and UI copy (`front/src/lib/notifications.js:90`). |
| **B. In-app deadline notifications** | **PARTIALLY IMPLEMENTED** | `Notification` schema, `"Deadline Reminders"` category, `dispatchNotification()`, `NotificationBell.jsx`, and `Notifications.jsx` work end-to-end for `Claim` 7/3/1d alerts. Missing 14d, `SavedScheme` coverage, pending-doc details, and deadline-extension notifications. |
| **C. Email deadline reminders** | **PARTIALLY IMPLEMENTED** | `EmailDelivery`, `buildNotificationEmail()`, verified-email gate, `deadlineReminders.email` preference, and retry sweep work end-to-end for `Claim` 7/3/1d alerts. Missing 14d, `SavedScheme`, pending-doc counts, and extension alerts. |
| **D. Duplicate reminder prevention** | **FULLY IMPLEMENTED** *(within current `Claim` scope; Live DB: **CANNOT VERIFY**)* | Enforced via MongoDB unique indexes `{ user: 1, dedupeKey: 1 }` on both `Notification.model.js:87` and `EmailDelivery.model.js:99`, `dedupeKey: deadline:${claim._id}:${endDateKey}:${daysRemaining}d`, plus `SchedulerLock.model.js`. *(Note: adding `SavedScheme` requires switching `dedupeKey` to user+scheme scope so a user who both saves and tracks doesn't get 2 reminders.)* |
| **E. Personal pending-document reminders** | **PARTIALLY IMPLEMENTED** | `getPendingDocumentCount()` fires `"Documents Pending"` on `notifyClaimStarted` and `notifyClaimStatusChanged` (`Preparing Documents`), **but** is **NOT** integrated into `notifyDeadlineApproaching()`. Also unavailable as personal progress for `SavedScheme`-only users without a `Claim` (only `scheme.requiredDocuments.length` is known there). |
| **F. Official deadline extension notifications** | **NOT IMPLEMENTED** | No `previousEndDate` / `deadlineUpdatedAt` schema fields, no scheme-mutation/migration diff emitter, and no `"Deadline Extended"` notification builder or template copy exist anywhere in `back/src/`. |

---

## 8. Recommended Implementation Architecture (Blueprint Only)

To deliver a complete, production-safe v1 without duplicating systems or adding npm packages:

### 1. Harden Scheme Deadline Metadata (`Scheme.model.js` + Dataset Hygiene)
- Add optional, backward-compatible metadata under `Scheme.application`:
  - `deadlineType`: `{ type: String, enum: ["fixed", "rolling", "seasonal", "unknown"], default: "unknown" }`
  - `deadlineVerified`: `{ type: Boolean, default: false }`
  - `deadlineLastCheckedAt`: `{ type: Date }`
  - `previousEndDate`: `{ type: Date }`
  - `deadlineUpdatedAt`: `{ type: Date }`
- **Data Remediation Prerequisite:** Before enabling production reminders broadly, audit the 6 synthetic `2027-*` `endDate` entries from `schemes.baseline.json` (clear `endDate` & mark `deadlineType: "rolling"` for open-ended schemes; mark genuine fixed deadlines like `PM SVANidhi` / `PM Vishwakarma` or seasonal schemes explicitly).
- **Scheduler Safety Filter:** Only emit automated deadline reminders when:
  - `scheme.application.status !== "Closed"`
  - `scheme.application.endDate` is a valid future/today `Date` (`daysRemaining >= 0`)
  - `scheme.sourceVerification?.verificationStatus === "verified"` **and** (`scheme.application.deadlineVerified === true` or `scheme.application.deadlineType === "fixed"`) — preventing alerts on unverified or synthetic placeholder dates.

### 2. Unify Target Audience (`Claim` + `SavedScheme`) Without Duplicate Alerts
- Query both:
  1. Active `Claim` records (`status` in `["Planning to Apply", "Preparing Documents", "Ready to Submit", "On Hold"]`), fetching `user`, `scheme`, and `documents`.
  2. `SavedScheme` bookmarks (`SavedScheme.find({})` after fixing the `savedScheme.model` lowercase import bug in `savedScheme.controller.js`).
- Build a per-user-per-scheme candidate map keyed by `${userId}:${schemeId}`:
  - If the user has an **active `Claim`**, use the `Claim` (richer context: `claim._id`, `claim.documents`, `actionUrl: /my-claims/${claim._id}`).
  - If the user has a **terminal `Claim`** (`Application Submitted`, `Under Review`, `Approved`, `Rejected`) **and** still has a `SavedScheme` bookmark, **suppress** deadline reminders (they already submitted or closed their attempt).
  - If the user only has a **`SavedScheme`**, target `/schemes/${scheme._id}` with `"View Scheme"`.
- Standardize `dedupeKey` to:
  `deadline:${userId}:${scheme._id}:${endDateKey}:${milestone}d`
  This guarantees at most **one** in-app notification and **one** email per user, scheme, closing date, and milestone (`14`, `7`, `3`, `1`), regardless of whether the scheme is saved, tracked, or both, and naturally permits new reminders if `endDate` changes.

### 3. Add `14`-Day Milestone & Personal Pending-Document Context
- Update `DEADLINE_MILESTONE_DAYS` to `[14, 7, 3, 1]` (or ordered array `[1, 3, 7, 14]`).
- Inside `notifyDeadlineApproaching`:
  - If `claim` exists, compute `pendingDocs = getPendingDocumentCount(claim.documents || [])`.
  - Append context cleanly when `pendingDocs > 0` (e.g., *"You still have 3 documents not yet prepared in your checklist."*) or when `pendingDocs === 0 && claim.documents.length > 0` (*"Your document checklist is ready — complete submission before the closing date."*).
  - If `SavedScheme`-only and `scheme.requiredDocuments?.length > 0`, mention *"Start tracking in My Claims to manage your N-document checklist."*

### 4. Deadline Extension Notifications
- Add a reusable helper `notificationService.notifyDeadlineExtended({ userId, claim, scheme, previousEndDate, newEndDate })`:
  - Only fires when `newEndDate > previousEndDate` and both dates are valid/verified and `newEndDate > now`.
  - Uses category `"Deadline Reminders"` (respecting `deadlineReminders` in-app/email preferences) and `dedupeKey: deadline-extended:${userId}:${scheme._id}:${prevKey}->${newKey}`.
  - Call this helper from any future admin scheme-update controller and/or an idempotent flag on scheme sync scripts (`migratePhase5Final60.js` / `seedSchemes.js`) when an existing scheme's `application.endDate` advances.

### 5. Resilient Scheduling for Sleeping Backends (Idempotent Catch-Up + Optional External Cron Hook)
- **Window-Based Catch-Up (instead of exact `===` day match):** Keep milestones `[14, 7, 3, 1]` as threshold buckets (`milestone = smallest M in [1, 3, 7, 14] where daysRemaining <= M`? Better yet: only trigger bracket catch-up for `[currentBucket]` within e.g. 24–48h of `SchedulerLock.lastRunAt` so a user saving a scheme 5 days before deadline doesn't retroactively get a 7-day + 14-day burst, OR store/assign the single highest-urgency applicable milestone `[1, 3, 7, 14]` when missed within a tight catch-up window and skip older passed brackets!).
  - Specifically, for a missed run (e.g., server slept across `08:00` IST and wakes at `11:00` IST the same day), running `runDeadlineRemindersJob()` on **server startup** (`server.js`) and on an **authenticated/secret-protected internal cron endpoint** (`POST /api/internal/cron/deadline-reminders` protected by `CRON_SECRET` timing-safe header comparison) ensures an external free cron pinger (GitHub Actions / UptimeRobot / Render Cron) or restart executes the exact day's run idempotently via `SchedulerLock` + `dedupeKey`.
  - Keeping `runDeadlineRemindersJob()` idempotent allows multiple triggers per day with zero duplicate notifications or emails.

---

## 9. Potential Risks & Dependencies

1. **False Positive Alerts from Legacy Baseline Dates:** Enabling reminders immediately on all `Scheme` rows with `endDate` would alert users on 6 ongoing national schemes (`PM-JAY`, `PM-KISAN`, `Mudra`, `e-Shram`, `Sukanya Samriddhi`, `Atal Pension`) when their synthetic `2027` dates approach. Requires `deadlineVerified` / `deadlineType` gating and data cleanup first.
2. **Linux Case-Sensitivity Bug in `savedScheme.controller.js`:** Line 2 imports `../models/savedScheme.model` while the file is `SavedScheme.model.js`. Importing `SavedScheme.model.js` inside `scheduler.service.js` on Linux would work for the scheduler, whereas `savedScheme.controller.js` itself risks crashing or creating a duplicate Mongoose model registration if case differs (`mongoose.models.SavedScheme` check mitigates double compile only if resolved).
3. **Sleeping Free-Tier Hosting:** Pure in-process `node-cron` cannot wake a sleeping container; pairing it with a `CRON_SECRET`-authenticated HTTP endpoint + startup check (respecting `SchedulerLock`) solves this without Redis/BullMQ.
4. **Notification Fatigue / Backfill Bursts:** If a user tracks/saves a scheme when `daysRemaining = 2`, only the `3`-day (or upcoming `1`-day) alert should ever fire—never backfilled `14`-day and `7`-day reminders simultaneously.
5. **Email Quota Limits:** Bulk reminders to verified users over free Gmail SMTP (`claimit.india@gmail.com`) are subject to daily Gmail sending limits (~500/day); batching via `EmailDelivery` with rate pacing/retry backoff protects HTTP threads and prevents crashes.
6. **Zero New Dependencies Needed:** Existing `node-cron`, `nodemailer`, `mongoose`, `SchedulerLock`, `Notification`, and `EmailDelivery` cover 100% of requirements.

---

## 10. Estimated Files That Would Need Modification (When Approved)

| Layer | File Path | Planned Change (Future Implementation Phase) |
| --- | --- | --- |
| **Model** | `back/src/models/Scheme.model.js` | Add optional `application.deadlineType`, `deadlineVerified`, `deadlineLastCheckedAt`, `previousEndDate`, `deadlineUpdatedAt` |
| **Controller** | `back/src/controllers/savedScheme.controller.js` | Fix `../models/SavedScheme.model` casing; optionally include `application.endDate` in `getSavedSchemes` |
| **Service** | `back/src/services/scheduler.service.js` | Add `14`d milestone, query `Claim` + `SavedScheme` (deduped), gate by `sourceVerification` & `deadlineVerified`/`fixed`, support catch-up / secret cron trigger |
| **Service** | `back/src/services/notification.service.js` | Update `notifyDeadlineApproaching` (user+scheme `dedupeKey`, include pending doc count from `claim.documents`, `/my-claims/:id` CTA when claim exists); add `notifyDeadlineExtended` |
| **Routes / App** | `back/src/routes/index.routes.js` (or new internal cron route) | Optional `CRON_SECRET`-protected `POST /api/internal/cron/notifications` for sleeping hosts |
| **Server** | `back/src/server.js` | Optional startup catch-up invocation alongside `startNotificationSchedulers()` |
| **Data / Seed** | `back/src/data/schemes.baseline.json` / `data-pipeline/output/phase5_final_60/final_60_schemes.json` / migration script | Annotate `deadlineType` (`rolling` vs `fixed`), clear synthetic `2027` dates, mark verified fixed deadlines |
| **Tests** | `back/src/scripts/notification.test.js` | Add tests for 14d milestone, `SavedScheme` reminders, Claim+SavedScheme dedupe, pending doc counts in deadline alerts, unverified/rolling filtering, and deadline extension alerts |
| **Frontend** | `front/src/lib/notifications.js` | Update `deadlineReminders` description from `"7, 3, and 1 day"` to `"14, 7, 3, and 1 day"` (and mention saved/tracked schemes + extensions) |
| **Frontend** *(Optional UX)* | `front/src/components/shared/SavedSchemeCard.jsx` & `SchemeDetailSections.jsx` | Display verified deadline countdown badges clearly without altering layout |
