# ClaimIt — Phase 5.3: Safe Migration Readiness Report (Option A — Zero-Deletion Soft-Archive)

**Generated:** 2026-12-18  
**Database Status:** **UNMODIFIED (`17` documents intact; zero writes executed against `test`)**  
**Approved Strategy:** Option A — Zero-Deletion Soft-Archive (`64` total stored = `60` `Active` demo schemes + `4` `Closed` legacy schemes)

---

## 1. Implementation Files Prepared

| Component | Path | Purpose |
|---|---|---|
| **Backup Script (Step 1)** | `back/src/scripts/backupPhase5Database.js` | Lossless Extended JSON (`EJSON`, `relaxed: false`) read-only export of `schemes`, `claims`, `savedschemes`, `notifications`, and `conversations` with per-file SHA-256 checksums and `manifest.json`. |
| **Migration Script (Step 2)** | `back/src/scripts/migratePhase5Final60.js` | Transaction-aware, idempotent importer supporting strict zero-write `--dry-run`, automatic pre-write backup, `_id`-preserving `updateOne` for `13` overlapping schemes, `47` net-new inserts, and `4` soft-archives (`Closed`). |
| **Discover API Update (Step 3)** | `back/src/controllers/scheme.controller.js` | Defaults `GET /api/schemes` (`getAllSchemes`) to `"application.status": "Active"`; supports explicit `?includeClosed=true` (and optional `status`) **only** for authorized admin requests (`401`/`403` enforced otherwise). |
| **Automated Test Suite (Step 4)** | `back/src/scripts/phase5Migration.test.js` | End-to-end throwaway-DB integration suite testing backup, `--dry-run`, live-simulated migration, `_id` preservation, foreign-key integrity, idempotent re-run, Discover API filtering/admin auth, and Eligibility/AI compatibility. |

---

## 2. Backup Strategy (`backupPhase5Database.js`)

Before any database write runs (`--execute`), `runPhase5Migration()` automatically invokes `createDatabaseBackup()` (unless `--skip-backup` is passed explicitly):
- **Collections Exported:** `schemes`, `claims`, `savedschemes`, `notifications`, `conversations`.
- **Format:** MongoDB Extended JSON (`bson.EJSON.stringify(..., { relaxed: false })`) preserving exact `ObjectId` and `Date` types losslessly.
- **Integrity Verification:** Generates `manifest.json` recording timestamp, database name, document counts per collection, and SHA-256 file hashes under `data-pipeline/output/phase5_final_60/backups/backup_<timestamp>/`.

---

## 3. Dedicated Importer Guarantees (`migratePhase5Final60.js`)

- **`_id` Preservation (`13`):** Matches overlapping documents via `schemeKey()` and executes `$set` `updateOne({ _id: existing._id }, ...)` so every existing `Claim`, `SavedScheme`, `Notification`, and `Conversation` foreign key remains untouched.
- **Field-Complete Updates:** Unlike stock `seedSchemes.js` (which omits `eligibility` and `application` updates on existing matches), updates all schema fields (`estimatedBenefit`, `eligibility`, `requiredDocuments`, `application`, `department`, `officialLinks`, `description`, `sourceVerification`, `tags`, `featured`).
- **47 Net-New Inserts:** Unwraps `entry.mongooseRecord`, revives ISO dates via `reviveDates()`, and validates all `60` documents against `validateRecord()` + `Scheme.model.js` before touching the database.
- **Zero-Deletion Soft-Archive (`4` Legacy):** Sets `application.status = "Closed"`, `featured = false`, `sourceVerification.verificationStatus = "needs_review"`, and explanatory `auditNotes` on the `4` legacy records without removing a single record or user bookmark.
- **Duplicate & Safety Guards:** Aborts prior to any write if internal duplicates exist, DB already has duplicate `schemeKey()` records, or unexpected extra schemes outside the `13 + 4` set appear.
- **Transactions & Idempotency:** Auto-detects replica-set transaction support via `admin.command({ hello: 1 })` (confirmed `transactionsSupported: true` on `test`) and wraps writes inside `session.withTransaction(...)`. Repeated execution skips already-synchronized docs (`0` updates / `0` inserts / `0` archives).

---

## 4. Discover API Changes (`scheme.controller.js`)

- **Default Public Behavior:** `GET /api/schemes` enforces `query["application.status"] = "Active"`, returning only the `60` Active demo schemes across all filters (`search`, `category`, `gender`, `state`, `occupation`, `casteCategory`, `education`, `income`, `age`, `benefitType`, `featured`), sorts, and pagination.
- **Admin Access (`includeClosed=true`):**
  - Unauthenticated calls or requests without valid admin credentials receive `401 Unauthorized` / `403 Forbidden`.
  - Authorized admin requests (Bearer JWT with `role: "admin"` / `isAdmin: true`, matching `ADMIN_USER_IDS` / `ADMIN_EMAILS`, or valid constant-time `x-admin-api-key` matching `ADMIN_API_KEY`) can view all `64` schemes (`?includeClosed=true`) or filter by `?includeClosed=true&status=Closed|Upcoming|Active`.
- **Untouched Services:** `eligibility.service.js`, `ai.schemeDiscovery.service.js`, `getSchemeById`, `auth.middleware.js`, and all frontend components remain untouched.

---

## 5. Verification & Test Results

### A. Live `test` Database Dry-Run (`migratePhase5Final60.js`, `dryRun: true`)
Executed read-only against `test` (`Scheme count before=17, after=17`):

| Metric | Observed Result |
|---|---|
| `mode` | `"DRY_RUN"` (`0` DB writes) |
| `databaseName` | `"test"` |
| `transactionsSupported` | `true` |
| `existingBefore` | `17` |
| `plannedUpdates` (exact `_id` matches preserved) | **`13`** (`H01`, `A01`–`A05`, `M01`–`M02`, `S01`–`S05`) |
| `plannedInserts` | **`47`** |
| `plannedSoftArchives` (`4` legacy) | **`4`** (`National Scholarship Scheme`, `Skill India Mission`, `PMAY (1.0)`, `PM Ujjwala Yojana`) |
| `projectedTotal` | **`64`** |
| `projectedActive` | **`60`** |
| `projectedClosed` | **`4`** |
| Pre-existing orphans (historical pre-seed IDs) | `1` Claim (`6a6256...`), `1` SavedScheme (`6a5fa3...`) — untouched |

### B. Throwaway Local DB Migration & API Test Suite (`phase5Migration.test.js`)
Executed on isolated `mongodb://127.0.0.1:27017/claimit_test_phase5_migration` (**7 passed, 0 failed**):
- **T1:** Backup exported all `5` collections losslessly with SHA-256 checksums.
- **T2:** `--dry-run` executed `0` writes and projected exact `13` overlaps, `47` inserts, `4` archives, `60` Active / `64` total.
- **T3:** Executed Run #1 -> `64` total, `60` Active, `4` Closed, `13/13` `_id`s preserved, `0` duplicates, `0` broken references (`Claims` & `SavedSchemes` populate cleanly).
- **T4:** Re-run #2 -> `0` updates, `60` skipped up-to-date, `0` inserts, `0` archives, `4` already-archived (100% idempotent).
- **T5:** Public `GET /api/schemes` returned `60` Active schemes (`PMAY` search returned only `PMAY-U 2.0`).
- **T6:** `?includeClosed=true` returned `401` (unauthenticated), `403` (non-admin / invalid key), and `200` (`64` total; `4` when `status=Closed`) for authorized admin.
- **T7:** Eligibility, `computeSchemeQualitySummary()` (`verifiedSchemeCount: 35`, `needsReviewSchemeCount: 4`), and AI Discovery all passed cleanly.

### C. Full Backend Regression Suite (`npm test` in `back/`)
All `7` existing suites (`eligibility.test.js`, `claim.test.js`, `notification.test.js`, `ai.test.js`, `ai.chat.test.js`, `schemeIntegration.test.js`, `googleAuth.test.js`) **PASSED (`exit code 0`, `0` failures)**.

---

## 6. Pending Approval Gate

No production database write has been performed. Upon explicit approval to execute, run the backed-up migration command against the configured `MONGO_URI`:

```bash
cd back
node src/scripts/migratePhase5Final60.js --execute
```
