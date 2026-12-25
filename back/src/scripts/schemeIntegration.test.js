/**
 * schemeIntegration.test.js
 *
 * Integration + unit tests for Claude scheme research integration:
 *  - Safe idempotent seeding preserving existing 11 schemes + MongoDB _ids
 *  - SavedScheme & Claim referential integrity across seed runs
 *  - Source verification metadata & research quarantine preservation
 *  - Structured eligibility engine evaluators (BPL, Rural/Urban, Disability,
 *    Minority, Land Ownership, Household Income & Tiers, Excluded States,
 *    Min Income, Exclusions, OR-Branches)
 *  - Scheme data quality summary endpoint + service
 *  - Phase 1 AI Discovery & Explainer integration with enriched dataset
 */

const assert = require("assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET = process.env.JWT_SECRET || "claimit_test_jwt_secret";
process.env.AI_ENABLED = "true";
process.env.AI_PROVIDER = "gemini";

const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_scheme_integration"
);

const app = require("../app");
const Scheme = require("../models/Scheme.model");
const User = require("../models/User.model");
const Claim = require("../models/Claim.model");
const SavedScheme = require("../models/SavedScheme.model");
const { runSeed } = require("./seedSchemes");
const {
  checkSchemeEligibility,
  evaluateDetailedEligibility,
} = require("../services/eligibility.service");
const { computeSchemeQualitySummary } = require("../services/schemeQuality.service");
const { discoverSchemesWithAi } = require("../services/ai/ai.schemeDiscovery.service");
const { explainEligibilityWithAi } = require("../services/ai/ai.eligibilityExplanation.service");
const aiProvider = require("../services/ai/ai.provider");
const { aiCache } = require("../services/ai/ai.cache");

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

async function api(baseUrl, reqPath, { method = "GET", token } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${reqPath}`, { method, headers });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function run() {
  const baselineData = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../data/schemes.baseline.json"), "utf8")
  );
  const reviewData = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../data/schemes.review.json"), "utf8")
  );

  console.log("\n--- UNIT TESTS: Structured Advanced Eligibility Rules ---");

  await test("S0: Test DB guard refuses non-test/production URIs before dropDatabase()", () => {
    const prevTest = process.env.TEST_MONGO_URI;
    const prevProd = process.env.MONGO_URI;
    try {
      process.env.TEST_MONGO_URI = "mongodb://127.0.0.1:27017/claimit";
      assert.throws(() => resolveSafeTestMongoUri(), /Database Test Safety Error/);

      process.env.MONGO_URI = "mongodb://127.0.0.1:27017/claimit_test_collision";
      process.env.TEST_MONGO_URI = "mongodb://127.0.0.1:27017/claimit_test_collision";
      assert.throws(() => resolveSafeTestMongoUri(), /Database Test Safety Error/);
    } finally {
      if (prevTest === undefined) delete process.env.TEST_MONGO_URI;
      else process.env.TEST_MONGO_URI = prevTest;
      if (prevProd === undefined) delete process.env.MONGO_URI;
      else process.env.MONGO_URI = prevProd;
    }
  });

  await test("S1: Rural/Urban check rejects Rural user on Urban-only scheme & flags missing as Insufficient Info", () => {
    const urbanScheme = {
      name: "PMAY-U Test",
      eligibility: { ruralUrban: "Urban", maxAnnualIncome: 900000 },
      requiredDocuments: [],
      application: { status: "Active" },
    };
    const urbanUser = {
      annualIncome: 250000,
      residenceType: "Urban",
      state: "Madhya Pradesh",
    };
    const ruralUser = {
      annualIncome: 250000,
      residenceType: "Rural",
      state: "Madhya Pradesh",
    };
    const unspecifiedUser = { annualIncome: 250000, state: "Madhya Pradesh" };

    assert.strictEqual(checkSchemeEligibility(urbanUser, urbanScheme).eligible, true);
    assert.strictEqual(checkSchemeEligibility(ruralUser, urbanScheme).eligible, false);
    assert.strictEqual(
      evaluateDetailedEligibility(ruralUser, urbanScheme).eligibilityCompatibility,
      "Not Eligible"
    );
    assert.strictEqual(
      evaluateDetailedEligibility(unspecifiedUser, urbanScheme).eligibilityCompatibility,
      "Insufficient Information"
    );
    assert.strictEqual(
      evaluateDetailedEligibility(urbanUser, urbanScheme).eligibilityCompatibility,
      "Eligible"
    );
  });

  await test("S2: Income tiers & household income basis correctly tag matching tier & warn on household verification", () => {
    const tieredScheme = {
      name: "Housing Tiered",
      eligibility: {
        ruralUrban: "Urban",
        maxAnnualIncome: 900000,
        incomeBasis: "household",
        incomeTiers: [
          { label: "EWS", minAnnualIncome: 0, maxAnnualIncome: 300000, description: "Up to ₹3L" },
          { label: "LIG", minAnnualIncome: 300001, maxAnnualIncome: 600000, description: "₹3L–₹6L" },
        ],
      },
    };
    const res = evaluateDetailedEligibility(
      { annualIncome: 240000, residenceType: "Urban" },
      tieredScheme
    );
    assert.strictEqual(res.matchedIncomeTier, "EWS");
    assert.strictEqual(res.eligibilityCompatibility, "Potentially Eligible");
    assert.ok(res.unverifiedConditions.some((c) => /household annual income/i.test(c)));
  });

  await test("S3: BPL, Disability (min%), Minority & Excluded States structured rules work safely", () => {
    const complexScheme = {
      name: "Structured Welfare",
      eligibility: {
        bplRequired: true,
        excludedStates: ["Odisha", "Telangana"],
        disabilityCriteria: { required: true, minPercentage: 40 },
        minorityCriteria: { required: true },
        minAnnualIncome: 50000,
      },
    };

    const passingUser = {
      state: "Bihar",
      annualIncome: 120000,
      isBpl: true,
      hasDisability: true,
      disabilityPercentage: 60,
      isMinority: true,
    };
    const detailedPass = evaluateDetailedEligibility(passingUser, complexScheme);
    assert.strictEqual(detailedPass.eligibilityCompatibility, "Potentially Eligible");
    assert.ok(detailedPass.matchedCriteria.length >= 4);

    assert.strictEqual(
      evaluateDetailedEligibility({ ...passingUser, state: "Odisha" }, complexScheme)
        .eligibilityCompatibility,
      "Not Eligible"
    );
    assert.strictEqual(
      evaluateDetailedEligibility({ ...passingUser, isBpl: false }, complexScheme)
        .eligibilityCompatibility,
      "Not Eligible"
    );
    assert.strictEqual(
      evaluateDetailedEligibility(
        { ...passingUser, disabilityPercentage: 25 },
        complexScheme
      ).eligibilityCompatibility,
      "Not Eligible"
    );
    assert.strictEqual(
      evaluateDetailedEligibility({ ...passingUser, isMinority: false }, complexScheme)
        .eligibilityCompatibility,
      "Not Eligible"
    );
    assert.strictEqual(
      evaluateDetailedEligibility({ ...passingUser, annualIncome: 30000 }, complexScheme)
        .eligibilityCompatibility,
      "Not Eligible"
    );
  });

  await test("S4: Land ownership & exclusions always block false 'Eligible' classification", () => {
    const farmerScheme = {
      name: "Land Subsidy",
      eligibility: {
        occupations: ["Farmer"],
        landOwnership: { required: true, maxHectares: 5, description: "Max 5 hectares" },
        exclusions: ["Income tax payers excluded"],
      },
    };
    const res = evaluateDetailedEligibility({ occupation: "Farmer" }, farmerScheme);
    assert.strictEqual(res.eligibilityCompatibility, "Potentially Eligible");
    assert.ok(res.officialVerificationRequirements.length >= 2);
  });

  await test("S5: Structured OR-branches pass if any branch satisfies, fail if all branches fail", () => {
    const orScheme = {
      name: "Multi-Path Support",
      eligibility: {
        orBranches: [
          { label: "Female Citizen", conditions: { gender: ["Female"] } },
          { label: "Senior Male", conditions: { gender: ["Male"], minAge: 60 } },
        ],
      },
    };

    const femaleYoung = evaluateDetailedEligibility(
      { gender: "Female", age: 25 },
      orScheme
    );
    assert.strictEqual(femaleYoung.eligibilityCompatibility, "Eligible");

    const maleSenior = evaluateDetailedEligibility(
      { gender: "Male", age: 65 },
      orScheme
    );
    assert.strictEqual(maleSenior.eligibilityCompatibility, "Eligible");

    const maleYoung = evaluateDetailedEligibility(
      { gender: "Male", age: 30 },
      orScheme
    );
    assert.strictEqual(maleYoung.eligibilityCompatibility, "Not Eligible");
  });

  console.log("\n--- INTEGRATION TESTS: Seed Idempotency, Refs, Quality & AI ---");

  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  const origGenerateJson = aiProvider.generateJson;
  aiProvider.generateJson = async () => ({
    ok: false,
    reason: "ai_unavailable",
    message: "Offline integration test mode",
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    // Seed existing 11 schemes first (simulating pre-existing live ClaimIt DB)
    const insertedBaseline = await Scheme.insertMany(
      baselineData.map((b) => ({
        ...b,
        application: {
          ...b.application,
          ...(b.application?.startDate
            ? { startDate: new Date(b.application.startDate) }
            : {}),
          ...(b.application?.endDate
            ? { endDate: new Date(b.application.endDate) }
            : {}),
        },
      }))
    );

    const kisanBefore = insertedBaseline.find((s) => s.name === "PM Kisan Samman Nidhi");
    const jayBefore = insertedBaseline.find((s) => /Ayushman Bharat/.test(s.name));
    assert.ok(kisanBefore && jayBefore);

    const user = await User.create({
      fullName: "Test Farmer",
      email: "farmer.test@example.com",
      password: "HashedPasswordPlaceholder!",
      emailVerified: true,
      registrationOtpPending: false,
      age: 34,
      gender: "Male",
      state: "Gujarat",
      annualIncome: 180000,
      occupation: "Farmer",
      category: "General",
      education: "12th Pass",
      residenceType: "Urban",
    });
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
      expiresIn: "1d",
    });

    const saved = await SavedScheme.create({ user: user._id, scheme: kisanBefore._id });
    const claim = await Claim.create({
      user: user._id,
      scheme: kisanBefore._id,
      status: "Planning to Apply",
    });

    await test("S6: Dry run does not modify DB", async () => {
      const dryReport = await runSeed({ dryRun: true, log: () => {} });
      assert.strictEqual(dryReport.researched.inserted.length, 6);
      assert.strictEqual(dryReport.researched.updated.length, 1);
      assert.strictEqual(await Scheme.countDocuments(), 11);
    });

    await test("S7: Real seed inserts 6 new schemes, refreshes PM-KISAN preserving _id & eligibility, skips 10 untouched", async () => {
      const r1 = await runSeed({ dryRun: false, log: () => {} });
      assert.strictEqual(r1.baseline.inserted.length, 0);
      assert.strictEqual(r1.baseline.skipped.length, 11);
      assert.strictEqual(r1.researched.inserted.length, 6);
      assert.strictEqual(r1.researched.updated.length, 1);
      assert.strictEqual(await Scheme.countDocuments(), 17);

      const kisanAfter = await Scheme.findById(kisanBefore._id).lean();
      assert.ok(kisanAfter);
      assert.strictEqual(kisanAfter.name, "PM Kisan Samman Nidhi");
      assert.strictEqual(kisanAfter.eligibility.minAge, 18);
      assert.strictEqual(kisanAfter.eligibility.maxAge, 100);
      assert.deepStrictEqual(
        kisanAfter.eligibility.casteCategories,
        ["General", "OBC", "SC", "ST"]
      );
      assert.strictEqual(kisanAfter.sourceVerification?.verificationStatus, "verified");
      assert.ok(kisanAfter.sourceVerification?.lastVerifiedDate);
      assert.ok(kisanAfter.sourceVerification?.mySchemeUrl);
      assert.ok(kisanAfter.sourceVerification?.auditNotes);

      const pmayUrban = await Scheme.findOne({
        name: "Pradhan Mantri Awas Yojana - Urban 2.0 (PMAY-U 2.0)",
      }).lean();
      assert.ok(pmayUrban);
      assert.strictEqual(pmayUrban.eligibility.ruralUrban, "Urban");
      assert.strictEqual(pmayUrban.eligibility.incomeBasis, "household");
      assert.strictEqual(pmayUrban.eligibility.incomeTiers.length, 3);
      assert.strictEqual(pmayUrban.sourceVerification.verificationStatus, "verified");

      // Ensure review/needs_review schemes were NOT inserted
      for (const rev of reviewData.schemes) {
        if (rev.name !== "PM Kisan Samman Nidhi") {
          const hit = await Scheme.findOne({ name: rev.name }).lean();
          assert.strictEqual(
            hit,
            null,
            `Quarantined scheme "${rev.name}" should not be seeded`
          );
        }
      }
    });

    await test("S8: Repeated seed run is 100% idempotent", async () => {
      const r2 = await runSeed({ dryRun: false, log: () => {} });
      assert.strictEqual(r2.baseline.inserted.length, 0);
      assert.strictEqual(r2.researched.inserted.length, 0);
      assert.strictEqual(r2.researched.updated.length, 0);
      assert.strictEqual(await Scheme.countDocuments(), 17);
    });

    await test("S9: SavedScheme and Claim references remain valid & populated after seeding", async () => {
      const savedLoaded = await SavedScheme.findById(saved._id).populate("scheme").lean();
      const claimLoaded = await Claim.findById(claim._id).populate("scheme").lean();
      assert.strictEqual(String(savedLoaded.scheme._id), String(kisanBefore._id));
      assert.strictEqual(String(claimLoaded.scheme._id), String(kisanBefore._id));
      assert.strictEqual(claimLoaded.scheme.name, "PM Kisan Samman Nidhi");
    });

    await test("S10: Scheme quality summary service & admin-only GET /api/schemes/quality-summary work (SEC-09)", async () => {
      const summary = await computeSchemeQualitySummary();
      assert.strictEqual(summary.totalSchemes, 17);
      assert.strictEqual(summary.verifiedSchemeCount, 7);
      assert.strictEqual(summary.missingOfficialLinksCount, 0);
      assert.ok(summary.lastVerificationDate);
      assert.strictEqual(summary.researchAudit.quarantinedReviewCount, 21);

      const unauth = await api(baseUrl, "/schemes/quality-summary");
      assert.strictEqual(unauth.status, 401);

      // Non-admin authenticated user receives 403
      const nonAdminRes = await api(baseUrl, "/schemes/quality-summary", { token });
      assert.strictEqual(nonAdminRes.status, 403);

      // Admin user (via ADMIN_EMAILS) receives 200
      const prevAdmins = process.env.ADMIN_EMAILS;
      process.env.ADMIN_EMAILS = "farmer.test@example.com";
      try {
        const adminRes = await api(baseUrl, "/schemes/quality-summary", { token });
        assert.strictEqual(adminRes.status, 200);
        assert.strictEqual(adminRes.data.success, true);
        assert.strictEqual(adminRes.data.data.totalSchemes, 17);
      } finally {
        if (prevAdmins === undefined) delete process.env.ADMIN_EMAILS;
        else process.env.ADMIN_EMAILS = prevAdmins;
      }
    });

    await test("S11: AI Discovery & AI Eligibility Explainer consume updated dataset & enriched fields", async () => {
      aiCache.clear();
      const discovery = await discoverSchemesWithAi({
        query: "I am a farmer in Gujarat looking for transport subsidy or irrigation",
        userId: user._id,
      });
      assert.ok(discovery.schemes.length > 0);
      const gujaratMatch = discovery.schemes.find((s) =>
        /Parivahan|Per Drop|Kisan Credit/i.test(s.name)
      );
      assert.ok(gujaratMatch, "Expected newly seeded scheme in AI discovery");
      assert.strictEqual(gujaratMatch.verificationStatus, "verified");
      assert.strictEqual(gujaratMatch.eligibilityCompatibility, "Potentially Eligible");
      assert.ok(Array.isArray(gujaratMatch.officialVerificationRequirements));
      assert.ok(gujaratMatch.officialVerificationRequirements.length > 0);

      const pmayUrbanDoc = await Scheme.findOne({
        name: "Pradhan Mantri Awas Yojana - Urban 2.0 (PMAY-U 2.0)",
      }).lean();
      const explanation = await explainEligibilityWithAi({
        schemeId: String(pmayUrbanDoc._id),
        userId: user._id,
      });
      assert.strictEqual(explanation.eligibilityCompatibility, "Potentially Eligible");
      assert.strictEqual(explanation.matchedIncomeTier, "EWS");
      assert.strictEqual(explanation.scheme.verificationStatus, "verified");
      assert.ok(explanation.scheme.lastVerifiedDate);
      assert.ok(explanation.unverifiedConditions.length > 0);
    });
  } finally {
    aiProvider.generateJson = origGenerateJson;
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }

  console.log("\n" + "=".repeat(50));
  console.log(`Scheme Integration Tests: ${passed} passed, ${failed} failed`);
  console.log("=".repeat(50));
  process.exitCode = failed > 0 ? 1 : 0;
}

run().catch((err) => {
  console.error("Fatal scheme integration test error:", err);
  process.exitCode = 1;
});
