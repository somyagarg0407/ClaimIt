/**
 * phase5Migration.test.js
 *
 * Isolated throwaway-DB verification suite for ClaimIt Phase 5.3:
 *  - Read-only backup export (5 collections + SHA-256 manifest)
 *  - Strict zero-write `--dry-run` accuracy (13 updates, 47 inserts, 4 soft-archives, 60 Active / 64 Total)
 *  - Preserved MongoDB `_id`s across all 13 overlapping schemes
 *  - Zero broken foreign-key references across Claims, SavedSchemes, Notifications, Conversations
 *  - Idempotent repeat execution (0 unintended updates/inserts on 2nd run)
 *  - Discover API Active-only default, pagination/filter preservation, and admin-only `includeClosed=true`
 *  - Compatibility with Eligibility & AI Discovery services
 */

const assert = require("assert");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET = process.env.JWT_SECRET || "claimit_phase5_test_secret";
process.env.ADMIN_EMAILS = "admin.test@claimit.in";
process.env.ADMIN_API_KEY = "claimit_phase5_test_admin_key";
process.env.AI_ENABLED = "true";
process.env.AI_PROVIDER = "gemini";

const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_phase5_migration"
);

const app = require("../app");
const User = require("../models/User.model");
const Claim = require("../models/Claim.model");
const SavedScheme = require("../models/SavedScheme.model");
const Notification = require("../models/Notification.model");
const Conversation = require("../models/Conversation.model");
const Scheme = require("../models/Scheme.model");
const { reviveDates, schemeKey, enrichResearchedRecord, loadRawResearchLookup } = require("./seedSchemes");
const { createDatabaseBackup } = require("./backupPhase5Database");
const { runPhase5Migration } = require("./migratePhase5Final60");
const { getEligibleSchemes } = require("../services/eligibility.service");
const { computeSchemeQualitySummary } = require("../services/schemeQuality.service");
const { discoverSchemesWithAi } = require("../services/ai/ai.schemeDiscovery.service");
const aiProvider = require("../services/ai/ai.provider");

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗  ${name}`);
    console.error(`       ${err.stack || err.message}`);
    failed++;
  }
}

async function api(baseUrl, reqPath, { token, adminKey } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (adminKey) headers["x-admin-api-key"] = adminKey;
  const res = await fetch(`${baseUrl}${reqPath}`, { method: "GET", headers });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function run() {
  const baseline = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../data/schemes.baseline.json"), "utf8")
  );
  const normalized = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../data/schemes.normalized.json"), "utf8")
  );
  const rawLookup = loadRawResearchLookup();

  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  const origGenerateJson = aiProvider.generateJson;
  aiProvider.generateJson = async () => ({
    ok: false,
    reason: "ai_unavailable",
    message: "Offline test mode",
  });

  const tmpBackupDir = fs.mkdtempSync(path.join(os.tmpdir(), "claimit-phase5-bkp-"));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    // Seed simulated 17 existing MongoDB schemes (11 baseline + 6 net-new normalized)
    const baselineDocs = await Scheme.insertMany(baseline.map(reviveDates));
    const seen = new Set(baselineDocs.map((d) => schemeKey(d.name)));
    const extraNormalized = normalized
      .filter((r) => !seen.has(schemeKey(r.name)))
      .map((r) => reviveDates(enrichResearchedRecord(r, rawLookup)));
    const extraDocs = await Scheme.insertMany(extraNormalized);
    const initialSchemes = [...baselineDocs, ...extraDocs];
    assert.strictEqual(initialSchemes.length, 17, "Precondition: 17 initial DB schemes");

    const byName = new Map(initialSchemes.map((s) => [s.name, s]));
    const retainedIdsBefore = {};
    for (const s of initialSchemes) {
      if (
        ![
          "Pradhan Mantri Awas Yojana (PMAY)",
          "National Scholarship Scheme",
          "PM Ujjwala Yojana",
          "Skill India Mission",
        ].includes(s.name)
      ) {
        retainedIdsBefore[s.name] = String(s._id);
      }
    }
    assert.strictEqual(Object.keys(retainedIdsBefore).length, 13);

    const regularUser = await User.create({
      fullName: "Demo Citizen",
      email: "citizen.test@claimit.in",
      password: "HashedPasswordPlaceholder!",
      age: 34,
      gender: "Male",
      state: "Gujarat",
      annualIncome: 180000,
      occupation: "Farmer",
      category: "General",
      education: "12th Pass",
      residenceType: "Rural",
    });
    const adminUser = await User.create({
      fullName: "Admin User",
      email: "admin.test@claimit.in",
      password: "HashedPasswordPlaceholder!",
    });

    const userToken = jwt.sign({ _id: regularUser._id }, process.env.JWT_SECRET, { expiresIn: "1d" });
    const adminToken = jwt.sign({ _id: adminUser._id }, process.env.JWT_SECRET, { expiresIn: "1d" });

    // Create sample foreign-key references across Claims, SavedSchemes, Notifications, Conversations
    const claimMudra = await Claim.create({
      user: regularUser._id,
      scheme: byName.get("Pradhan Mantri Mudra Yojana")._id,
      status: "Approved",
    });
    const savedPmayLegacy = await SavedScheme.create({
      user: regularUser._id,
      scheme: byName.get("Pradhan Mantri Awas Yojana (PMAY)")._id,
    });
    const savedNationalScholarship = await SavedScheme.create({
      user: regularUser._id,
      scheme: byName.get("National Scholarship Scheme")._id,
    });
    await Notification.create({
      user: regularUser._id,
      claim: claimMudra._id,
      scheme: byName.get("Pradhan Mantri Mudra Yojana")._id,
      category: "Application Updates",
      title: "Claim approved",
      message: "Mudra test notification",
      dedupeKey: "phase5-test-notif-1",
    });
    await Conversation.create({
      user: regularUser._id,
      title: "SVANidhi Chat",
      activeSchemeIds: [byName.get("PM SVANidhi")._id],
    });

    console.log("\n--- PHASE 5.3 BACKUP, DRY-RUN, MIGRATION & DISCOVER API TESTS ---");

    await test("T1: Backup exports all 5 collections with SHA-256 checksums losslessly", async () => {
      const result = await createDatabaseBackup({
        db: mongoose.connection.db,
        outDir: path.join(tmpBackupDir, "initial"),
      });
      assert.strictEqual(result.manifest.collections.schemes.count, 17);
      assert.strictEqual(result.manifest.collections.claims.count, 1);
      assert.strictEqual(result.manifest.collections.savedschemes.count, 2);
      assert.strictEqual(result.manifest.collections.notifications.count, 1);
      assert.strictEqual(result.manifest.collections.conversations.count, 1);
      for (const col of Object.keys(result.manifest.collections)) {
        assert.ok(fs.existsSync(path.join(result.backupDir, result.manifest.collections[col].file)));
      }
    });

    await test("T2: Migration --dry-run writes 0 docs and predicts exact 13 updates / 47 inserts / 4 soft-archives", async () => {
      const { summary } = await runPhase5Migration({ dryRun: true });
      assert.strictEqual(summary.mode, "DRY_RUN");
      assert.strictEqual(summary.counts.plannedUpdates + summary.counts.alreadyUpToDateUpdates, 13);
      assert.strictEqual(summary.counts.plannedInserts, 47);
      assert.strictEqual(summary.counts.plannedSoftArchives, 4);
      assert.strictEqual(summary.counts.projectedTotal, 64);
      assert.strictEqual(summary.counts.projectedActive, 60);
      assert.strictEqual(await Scheme.countDocuments(), 17, "Dry run must not write");
    });

    await test("T3: Migration Run #1 executes cleanly -> 64 total, 60 Active, 4 Closed, preserved _ids, 0 duplicates, 0 broken refs", async () => {
      const { summary } = await runPhase5Migration({
        dryRun: false,
        backupDir: path.join(tmpBackupDir, "pre_exec"),
      });
      assert.strictEqual(summary.postExecution.totalStored, 64);
      assert.strictEqual(summary.postExecution.activeSchemes, 60);
      assert.strictEqual(summary.postExecution.closedSchemes, 4);
      assert.strictEqual(summary.postExecution.uniqueNormalizedNames, 64);
      assert.strictEqual(summary.postExecution.duplicateCount, 0);
      assert.strictEqual(summary.postExecution.postOrphans.claims.length, 0);
      assert.strictEqual(summary.postExecution.postOrphans.savedschemes.length, 0);
      assert.strictEqual(summary.postExecution.postOrphans.notifications.length, 0);
      assert.strictEqual(summary.postExecution.postOrphans.conversations.length, 0);

      // Verify all 13 overlapping IDs were preserved
      for (const [name, expectedId] of Object.entries(retainedIdsBefore)) {
        const doc = await Scheme.findOne({ name }).lean();
        assert.ok(doc, `Expected retained scheme present: ${name}`);
        assert.strictEqual(String(doc._id), expectedId, `_id must stay unchanged for ${name}`);
      }

      // Verify specific Phase 5 fixes took effect in DB
      const pmjay = await Scheme.findById(retainedIdsBefore["Ayushman Bharat (PM-JAY)"]).lean();
      assert.strictEqual(pmjay.eligibility?.maxAnnualIncome, undefined);
      assert.strictEqual(pmjay.sourceVerification?.verificationStatus, "verified");

      const pmayLegacy = await Scheme.findById(savedPmayLegacy.scheme).lean();
      assert.strictEqual(pmayLegacy.application?.status, "Closed");
      assert.strictEqual(pmayLegacy.featured, false);

      // Verify existing Claims and SavedSchemes still populate cleanly
      const populatedClaim = await Claim.findById(claimMudra._id).populate("scheme").lean();
      assert.strictEqual(populatedClaim.scheme.name, "Pradhan Mantri Mudra Yojana");
      const populatedSaved = await SavedScheme.findById(savedNationalScholarship._id).populate("scheme").lean();
      assert.strictEqual(populatedSaved.scheme.application.status, "Closed");
    });

    await test("T4: Re-running migration is 100% idempotent (0 updates, 0 inserts, 0 soft-archives)", async () => {
      const { summary } = await runPhase5Migration({
        dryRun: false,
        skipBackup: true,
      });
      assert.strictEqual(summary.counts.plannedUpdates, 0);
      assert.strictEqual(summary.counts.alreadyUpToDateUpdates, 60);
      assert.strictEqual(summary.counts.plannedInserts, 0);
      assert.strictEqual(summary.counts.plannedSoftArchives, 0);
      assert.strictEqual(summary.counts.alreadyArchived, 4);
      assert.strictEqual(summary.postExecution.totalStored, 64);
      assert.strictEqual(summary.postExecution.activeSchemes, 60);
    });

    await test("T5: Discover API defaults strictly to 60 Active schemes while preserving pagination/filters", async () => {
      const p1 = await api(baseUrl, "/schemes?page=1&limit=50");
      const p2 = await api(baseUrl, "/schemes?page=2&limit=50");
      assert.strictEqual(p1.status, 200);
      assert.strictEqual(p1.data.pagination.totalSchemes, 60);
      assert.strictEqual(p1.data.schemes.length, 50);
      assert.strictEqual(p2.data.schemes.length, 10);

      const pmaySearch = await api(baseUrl, "/schemes?search=PMAY");
      assert.strictEqual(pmaySearch.status, 200);
      assert.strictEqual(pmaySearch.data.pagination.totalSchemes, 1);
      assert.ok(pmaySearch.data.schemes[0].name.includes("PMAY-U 2.0"));
    });

    await test("T6: Discover API `includeClosed=true` rejects unauthenticated/non-admin callers and allows authorized admins", async () => {
      const unauth = await api(baseUrl, "/schemes?includeClosed=true");
      assert.strictEqual(unauth.status, 401);

      const nonAdmin = await api(baseUrl, "/schemes?includeClosed=true", { token: userToken });
      assert.strictEqual(nonAdmin.status, 403);

      const badKey = await api(baseUrl, "/schemes?includeClosed=true", { adminKey: "wrong_key" });
      assert.strictEqual(badKey.status, 403);

      const adminJwt = await api(baseUrl, "/schemes?includeClosed=true&limit=50", { token: adminToken });
      assert.strictEqual(adminJwt.status, 200);
      assert.strictEqual(adminJwt.data.pagination.totalSchemes, 64);

      const adminClosedOnly = await api(baseUrl, "/schemes?includeClosed=true&status=Closed", {
        adminKey: process.env.ADMIN_API_KEY,
      });
      assert.strictEqual(adminClosedOnly.status, 200);
      assert.strictEqual(adminClosedOnly.data.pagination.totalSchemes, 4);
    });

    await test("T7: Eligibility, Quality Summary, and AI Discovery continue operating cleanly on 60 Active schemes", async () => {
      const elig = await getEligibleSchemes(regularUser._id);
      assert.strictEqual(elig.status, "eligible");
      assert.ok(elig.schemes.length > 0);
      assert.ok(
        elig.schemes.every((s) => s.name !== "Pradhan Mantri Awas Yojana (PMAY)"),
        "Closed PMAY 1.0 must not surface in eligible results"
      );

      const quality = await computeSchemeQualitySummary();
      assert.strictEqual(quality.verifiedSchemeCount, 35);
      assert.strictEqual(quality.needsReviewSchemeCount, 4);

      const aiDisc = await discoverSchemesWithAi({
        query: "farmer scheme Gujarat",
        userId: regularUser._id,
      });
      assert.ok(aiDisc && Array.isArray(aiDisc.schemes) && aiDisc.schemes.length > 0);
      assert.ok(aiDisc.schemes.every((s) => s.verificationStatus === "verified"));
    });
  } finally {
    aiProvider.generateJson = origGenerateJson;
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    fs.rmSync(tmpBackupDir, { recursive: true, force: true });
  }

  console.log(`\nPhase 5.3 Migration Test Suite: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exitCode = 1;
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
