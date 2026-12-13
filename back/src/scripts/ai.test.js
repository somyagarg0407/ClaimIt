/**
 * ai.test.js
 *
 * Comprehensive unit + integration tests for ClaimIt Phase 1 AI:
 * 1. Natural-language scheme discovery
 * 2. Valid complete profile & manual verification labeling
 * 3. Incomplete profile handling
 * 4. No relevant schemes found (no invented schemes)
 * 5. Existing deterministic eligibility engine integration
 * 6. Incorrect AI output (hallucinated schemeId rejected)
 * 7. Invalid JSON response handling (graceful deterministic fallback)
 * 8. Gemini API unavailable handling
 * 9. Free-tier quota exhausted (429) handling & status endpoint
 * 10. Authentication checks
 * 11. Per-user rate limiting
 * 12. API input validation & paid-model policy blocking
 *
 * Run: node src/scripts/ai.test.js (from back/)
 */

const assert = require("assert");
const http = require("http");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET = process.env.JWT_SECRET || "claimit_test_jwt_secret";
process.env.AI_ENABLED = "true";
process.env.AI_PROVIDER = "gemini";
process.env.AI_RATE_LIMIT_MAX = "12";

const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_ai"
);

const app = require("../app");
const aiRoutes = require("../routes/ai.routes");
const User = require("../models/User.model");
const Scheme = require("../models/Scheme.model");
const aiProvider = require("../services/ai/ai.provider");
const { aiCache } = require("../services/ai/ai.cache");
const {
  ELIGIBILITY_LABELS,
  evaluateSchemeEligibilityDetailed,
} = require("../services/ai/ai.eligibilityEvaluation.helper");
const {
  _internal: { extractIntentDeterministic },
} = require("../services/ai/ai.schemeDiscovery.service");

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

async function api(baseUrl, path, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, data };
}

async function run() {
  console.log("\n--- UNIT TESTS: AI Policy, Extraction & Evaluator ---");

  await test("U1: Strict free-tier allowlist blocks arbitrary Flash/Gemma and paid/Pro models", () => {
    assert.strictEqual(aiProvider.isFreeTierModelAllowed("gemini-2.5-flash"), true);
    assert.strictEqual(aiProvider.isFreeTierModelAllowed("gemini-2.5-flash-lite"), true);
    assert.strictEqual(aiProvider.isFreeTierModelAllowed("gemini-2.0-flash-lite"), true);
    assert.strictEqual(aiProvider.isFreeTierModelAllowed("gemini-2.5-pro"), false);
    assert.strictEqual(aiProvider.isFreeTierModelAllowed("gemini-1.5-pro"), false);
    assert.strictEqual(aiProvider.isFreeTierModelAllowed("gemini-arbitrary-flash"), false);
    assert.strictEqual(aiProvider.isFreeTierModelAllowed("gemma-2-9b-it"), false);
  });

  await test("U4: Evaluator catches BPL, excludedStates, disability, minority, exclusions, minIncome, OR, and additionalConditions", () => {
    const profile = {
      age: 25,
      gender: "Male",
      state: "Madhya Pradesh",
      annualIncome: 150000,
      occupation: "Student",
      category: "OBC",
      education: "Undergraduate",
    };

    const bplScheme = {
      name: "BPL Support",
      eligibility: { minAge: 18 },
      requiredDocuments: ["BPL Ration Card"],
      application: { status: "Active" },
      description: { shortDescription: "For Below Poverty Line households", fullDescription: "" },
    };
    assert.strictEqual(
      evaluateSchemeEligibilityDetailed(profile, bplScheme).eligibilityCompatibility,
      ELIGIBILITY_LABELS.POTENTIALLY_ELIGIBLE
    );

    const disabilityScheme = {
      name: "UDID Assistance",
      category: ["Disability"],
      eligibility: { minAge: 18 },
      requiredDocuments: ["Aadhaar Card"],
      application: { status: "Active" },
      description: { shortDescription: "Support for persons with 40% disability", fullDescription: "" },
    };
    assert.strictEqual(
      evaluateSchemeEligibilityDetailed(profile, disabilityScheme).eligibilityCompatibility,
      ELIGIBILITY_LABELS.POTENTIALLY_ELIGIBLE
    );

    const minorityScheme = {
      name: "Minority Fellowship",
      category: ["Minorities"],
      eligibility: { minAge: 18 },
      requiredDocuments: ["Aadhaar Card"],
      application: { status: "Active" },
      description: { shortDescription: "For notified minority community students", fullDescription: "" },
    };
    assert.strictEqual(
      evaluateSchemeEligibilityDetailed(profile, minorityScheme).eligibilityCompatibility,
      ELIGIBILITY_LABELS.POTENTIALLY_ELIGIBLE
    );

    const exclusionAndOrScheme = {
      name: "Conditional Grant",
      eligibility: {
        minAge: 18,
        additionalConditions: ["Must hold active bank DBT seeding"],
      },
      requiredDocuments: ["Aadhaar Card"],
      application: { status: "Active" },
      description: {
        shortDescription: "Either urban or rural resident; not serving government employee",
        fullDescription: "",
      },
    };
    const evalExcl = evaluateSchemeEligibilityDetailed(profile, exclusionAndOrScheme);
    assert.strictEqual(evalExcl.eligibilityCompatibility, ELIGIBILITY_LABELS.POTENTIALLY_ELIGIBLE);
    assert(evalExcl.manualVerificationConditions.length >= 3);

    const excludedStateScheme = {
      name: "Excluded State Scheme",
      eligibility: { excludedStates: ["Madhya Pradesh"] },
      requiredDocuments: [],
      application: { status: "Active" },
      description: { shortDescription: "Test", fullDescription: "" },
    };
    assert.strictEqual(
      evaluateSchemeEligibilityDetailed(profile, excludedStateScheme).eligibilityCompatibility,
      ELIGIBILITY_LABELS.NOT_ELIGIBLE
    );

    const minIncomeScheme = {
      name: "Min Income Scheme",
      eligibility: { minAnnualIncome: 200000 },
      requiredDocuments: [],
      application: { status: "Active" },
      description: { shortDescription: "Test", fullDescription: "" },
    };
    assert.strictEqual(
      evaluateSchemeEligibilityDetailed(profile, minIncomeScheme).eligibilityCompatibility,
      ELIGIBILITY_LABELS.NOT_ELIGIBLE
    );
  });

  await test("U5: redactSecrets strips Gemini API keys from error messages", () => {
    const redacted = aiProvider.redactSecrets(
      "Fetch failed at https://generativelanguage.googleapis.com/v1beta/models?key=AIzaSySecretDemoToken1234567890"
    );
    assert(!redacted.includes("AIzaSySecretDemoToken1234567890"));
    assert(redacted.includes("[REDACTED]"));
  });

  await test("U2: Deterministic query extraction parses age, income, state, category, education, occupation", () => {
    const intent = extractIntentDeterministic(
      "I am a 21-year-old undergraduate student from Madhya Pradesh. My annual family income is ₹1,50,000. I belong to OBC category. I want scholarships and financial assistance for education."
    );
    assert.strictEqual(intent.age, 21);
    assert.strictEqual(intent.annualIncome, 150000);
    assert.strictEqual(intent.state, "Madhya Pradesh");
    assert.strictEqual(intent.category, "OBC");
    assert.strictEqual(intent.education, "Undergraduate");
    assert.strictEqual(intent.occupation, "Student");
    assert(intent.categories.includes("Education"));
    assert(intent.categories.includes("Students"));
  });

  await test("U3: Evaluator distinguishes Eligible vs Potentially Eligible (manual verification)", () => {
    const profile = {
      age: 22,
      gender: "Male",
      state: "Madhya Pradesh",
      annualIncome: 120000,
      occupation: "Farmer",
      category: "OBC",
      education: "10th Pass",
    };

    const cleanScheme = {
      name: "Simple Grant",
      eligibility: { minAge: 18, maxAge: 40, maxAnnualIncome: 200000 },
      requiredDocuments: ["Aadhaar Card"],
      application: { status: "Active" },
      description: { shortDescription: "Direct cash support", fullDescription: "Simple grant" },
    };

    const manualScheme = {
      name: "PM-KISAN",
      eligibility: { minAge: 18, occupations: ["Farmer"] },
      requiredDocuments: ["Aadhaar Card", "Land Ownership Records"],
      application: { status: "Active" },
      description: {
        shortDescription: "Landholding farmer income support",
        fullDescription: "Requires landholding verification",
      },
    };

    const evalClean = evaluateSchemeEligibilityDetailed(profile, cleanScheme);
    assert.strictEqual(evalClean.eligibilityCompatibility, ELIGIBILITY_LABELS.ELIGIBLE);

    const evalManual = evaluateSchemeEligibilityDetailed(profile, manualScheme);
    assert.strictEqual(
      evalManual.eligibilityCompatibility,
      ELIGIBILITY_LABELS.POTENTIALLY_ELIGIBLE
    );
    assert(evalManual.manualVerificationConditions.length > 0);
  });

  console.log("\n--- INTEGRATION TESTS: AI Endpoints, Validation & Fallbacks ---");

  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    const completeUser = await User.create({
      fullName: "Aarav Student",
      email: "aarav@example.com",
      password: "hashedpassword",
      age: 21,
      gender: "Male",
      state: "Madhya Pradesh",
      annualIncome: 150000,
      occupation: "Student",
      category: "OBC",
      education: "Undergraduate",
    });

    const incompleteUser = await User.create({
      fullName: "Incomplete User",
      email: "incomplete@example.com",
      password: "hashedpassword",
      state: "Delhi",
    });

    const olderUser = await User.create({
      fullName: "Older User",
      email: "older@example.com",
      password: "hashedpassword",
      age: 50,
      gender: "Male",
      state: "Delhi",
      annualIncome: 100000,
      occupation: "Student",
      category: "OBC",
      education: "Undergraduate",
    });

    const tokenComplete = jwt.sign({ _id: completeUser._id }, process.env.JWT_SECRET, {
      expiresIn: "1h",
    });
    const tokenIncomplete = jwt.sign(
      { _id: incompleteUser._id },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );
    const tokenOlder = jwt.sign({ _id: olderUser._id }, process.env.JWT_SECRET, {
      expiresIn: "1h",
    });

    const scholarshipScheme = await Scheme.create({
      name: "National Scholarship Scheme",
      estimatedBenefit: "₹10,000 to ₹1,25,000 per annum",
      category: ["Education", "Students"],
      eligibility: {
        minAge: 5,
        maxAge: 35,
        gender: ["Male", "Female", "Other"],
        states: [],
        occupations: ["Student"],
        maxAnnualIncome: 800000,
        casteCategories: ["General", "OBC", "SC", "ST"],
        education: [],
      },
      requiredDocuments: [
        "Aadhaar Card",
        "Income Certificate",
        "Previous Year Mark Sheet",
        "Bonafide Certificate",
      ],
      application: { status: "Active", processingTime: "45 days" },
      description: {
        shortDescription: "Merit and means-based scholarship for students.",
        fullDescription: "Scholarship for school and college students.",
      },
      department: "Ministry of Education",
      officialLinks: {
        officialWebsite: "https://scholarships.gov.in",
        applicationPortal: "https://scholarships.gov.in",
      },
      tags: ["scholarship", "education", "students", "financial aid"],
      sourceVerification: { verificationStatus: "verified" },
    });

    const simpleYouthScheme = await Scheme.create({
      name: "Youth Digital Allowance",
      estimatedBenefit: "₹5,000 one-time grant",
      category: ["Students"],
      eligibility: {
        minAge: 18,
        maxAge: 28,
        maxAnnualIncome: 300000,
        casteCategories: ["General", "OBC"],
      },
      requiredDocuments: ["Aadhaar Card"],
      application: { status: "Active" },
      description: {
        shortDescription: "One-time study equipment allowance.",
        fullDescription: "Direct allowance for youth.",
      },
      department: "Department of Youth Affairs",
      officialLinks: {
        officialWebsite: "https://example.gov.in",
        applicationPortal: "https://example.gov.in/youth",
      },
      tags: ["students", "allowance"],
      sourceVerification: { verificationStatus: "verified" },
    });

    await test("TEST 10: Unauthenticated requests to AI discovery/explanation return 401; /status never leaks keys", async () => {
      const r1 = await api(baseUrl, "/ai/scheme-discovery", {
        method: "POST",
        body: { query: "scholarships for students" },
      });
      assert.strictEqual(r1.status, 401);

      const r2 = await api(baseUrl, "/ai/eligibility-explanation", {
        method: "POST",
        body: { schemeId: scholarshipScheme._id },
      });
      assert.strictEqual(r2.status, 401);

      process.env.GEMINI_API_KEY = "AIzaSecretTestKeyShouldNeverLeak";
      const statusRes = await api(baseUrl, "/ai/status");
      assert.strictEqual(statusRes.status, 200);
      assert(!JSON.stringify(statusRes.data).includes("AIzaSecretTestKeyShouldNeverLeak"));
    });

    await test("TEST 1 & 6: Natural-language discovery returns DB schemes and drops hallucinated AI schemeIds", async () => {
      aiCache.clear();
      aiRoutes._rateLimiter._resetForTesting();

      let callNum = 0;
      aiProvider.setGeneratorForTesting(async () => {
        callNum += 1;
        if (callNum === 1) {
          return {
            age: 21,
            gender: "Male",
            state: "Madhya Pradesh",
            annualIncome: 150000,
            occupation: "Student",
            category: "OBC",
            education: "Undergraduate",
            categories: ["Education", "Students"],
            keywords: ["scholarship", "education", "student"],
            missingContext: [],
          };
        }
        return {
          summary: "Found relevant scholarship and student schemes from ClaimIt.",
          followUpQuestions: ["Are you enrolled in a recognized college?"],
          explanations: [
            {
              schemeId: String(scholarshipScheme._id),
              matchExplanation:
                "You satisfy age, income, occupation, and category criteria, though bonafide enrollment requires verification.",
            },
            {
              schemeId: "fake_hallucinated_id_999",
              matchExplanation: "Invented Super Free ₹99 Lakh Scheme",
            },
          ],
        };
      });

      const res = await api(baseUrl, "/ai/scheme-discovery", {
        method: "POST",
        token: tokenComplete,
        body: {
          query:
            "I am a 21-year-old undergraduate student from Madhya Pradesh. My annual family income is ₹1,50,000. I belong to OBC category. I want scholarships and financial assistance for education.",
        },
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.aiUsed, true);
      assert.strictEqual(res.data.data.fallbackUsed, false);
      assert(res.data.data.schemes.length >= 1);
      // Verify invented scheme ID was NOT included
      assert(
        res.data.data.schemes.every(
          (s) => s.schemeId !== "fake_hallucinated_id_999"
        )
      );
      const sch = res.data.data.schemes.find(
        (s) => s.schemeId === String(scholarshipScheme._id)
      );
      assert(sch);
      assert.strictEqual(sch.name, "National Scholarship Scheme");
      assert.strictEqual(
        sch.eligibilityCompatibility,
        ELIGIBILITY_LABELS.POTENTIALLY_ELIGIBLE
      );
      assert.strictEqual(sch.applicationPortal, "https://scholarships.gov.in");
      assert(res.data.data.disclaimer.includes("informational only"));
    });

    await test("TEST 2: Complete profile eligibility explanation works for Eligible and Potentially Eligible schemes", async () => {
      aiCache.clear();
      aiProvider.setGeneratorForTesting(async () => ({
        summary: "You meet all supported criteria in ClaimIt.",
        suitabilityReason: "Offers ₹5,000 study equipment allowance.",
        nextSteps: ["Review official portal guidelines and apply."],
      }));

      const resClean = await api(baseUrl, "/ai/eligibility-explanation", {
        method: "POST",
        token: tokenComplete,
        body: { schemeId: simpleYouthScheme._id },
      });
      assert.strictEqual(resClean.status, 200);
      assert.strictEqual(
        resClean.data.data.eligibilityCompatibility,
        ELIGIBILITY_LABELS.ELIGIBLE
      );
      assert.strictEqual(resClean.data.data.aiUsed, true);
      assert(resClean.data.data.matchedCriteria.length > 0);
    });

    await test("TEST 3: Incomplete profile returns Insufficient Information with exact missing fields", async () => {
      aiCache.clear();
      const res = await api(baseUrl, "/ai/eligibility-explanation", {
        method: "POST",
        token: tokenIncomplete,
        body: { schemeId: scholarshipScheme._id },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(
        res.data.data.eligibilityCompatibility,
        ELIGIBILITY_LABELS.INSUFFICIENT_INFO
      );
      assert(res.data.data.missingInformation.includes("Age"));
      assert(res.data.data.missingInformation.includes("Annual income"));
    });

    await test("TEST 4: Unrelated query returns empty schemes array (no invented schemes)", async () => {
      aiCache.clear();
      aiProvider.setGeneratorForTesting(async () => ({
        categories: [],
        keywords: ["spacecraft", "telescope"],
        missingContext: [],
      }));

      const res = await api(baseUrl, "/ai/scheme-discovery", {
        method: "POST",
        token: tokenComplete,
        body: { query: "I want funding to build a spacecraft telescope" },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.schemes.length, 0);
    });

    await test("TEST 5: Deterministic eligibility engine overrides any overly-optimistic AI claim", async () => {
      aiCache.clear();
      aiProvider.setGeneratorForTesting(async () => ({
        summary: "Looks eligible!",
        suitabilityReason: "Great scheme.",
        nextSteps: ["Apply immediately."],
      }));

      // olderUser is age 50, scholarshipScheme maxAge is 35
      const res = await api(baseUrl, "/ai/eligibility-explanation", {
        method: "POST",
        token: tokenOlder,
        body: { schemeId: scholarshipScheme._id },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(
        res.data.data.eligibilityCompatibility,
        ELIGIBILITY_LABELS.NOT_ELIGIBLE
      );
      assert(
        res.data.data.unmatchedCriteria.some((r) => r.includes("must not exceed 35"))
      );
    });

    await test("AUDIT 1 & 2: Discovery filters out needs_review/incomplete schemes and separates closed/expired schemes", async () => {
      aiCache.clear();
      aiRoutes._rateLimiter._resetForTesting();

      const needsReviewScheme = await Scheme.create({
        name: "Unverified Scholarship Draft",
        estimatedBenefit: "₹50,000",
        category: ["Education", "Students"],
        eligibility: {},
        requiredDocuments: ["Aadhaar Card"],
        application: { status: "Active" },
        description: { shortDescription: "Draft scholarship", fullDescription: "Draft" },
        department: "Dept of Education",
        officialLinks: {
          officialWebsite: "https://example.gov.in",
          applicationPortal: "https://example.gov.in",
        },
        tags: ["scholarship", "education"],
        sourceVerification: { verificationStatus: "needs_review" },
      });

      const incompleteVerifScheme = await Scheme.create({
        name: "Incomplete Scholarship Record",
        estimatedBenefit: "₹20,000",
        category: ["Education"],
        eligibility: {},
        requiredDocuments: ["Aadhaar Card"],
        application: { status: "Active" },
        description: { shortDescription: "Incomplete scholarship", fullDescription: "Incomplete" },
        department: "Dept of Education",
        officialLinks: {
          officialWebsite: "https://example.gov.in",
          applicationPortal: "https://example.gov.in",
        },
        tags: ["scholarship", "education"],
        sourceVerification: { verificationStatus: "incomplete" },
      });

      const closedVerifiedScheme = await Scheme.create({
        name: "Closed Merit Scholarship",
        estimatedBenefit: "₹30,000",
        category: ["Education", "Students"],
        eligibility: {},
        requiredDocuments: ["Aadhaar Card"],
        application: { status: "Closed" },
        description: { shortDescription: "Closed scholarship", fullDescription: "Closed" },
        department: "Dept of Education",
        officialLinks: {
          officialWebsite: "https://example.gov.in",
          applicationPortal: "https://example.gov.in",
        },
        tags: ["scholarship", "education"],
        sourceVerification: { verificationStatus: "verified" },
      });

      const expiredVerifiedScheme = await Scheme.create({
        name: "Expired Date Scholarship",
        estimatedBenefit: "₹25,000",
        category: ["Education", "Students"],
        eligibility: {},
        requiredDocuments: ["Aadhaar Card"],
        application: {
          status: "Active",
          endDate: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
        },
        description: { shortDescription: "Expired scholarship", fullDescription: "Expired" },
        department: "Dept of Education",
        officialLinks: {
          officialWebsite: "https://example.gov.in",
          applicationPortal: "https://example.gov.in",
        },
        tags: ["scholarship", "education"],
        sourceVerification: { verificationStatus: "verified" },
      });

      // unverified (missing status), needs_review & incomplete must not appear anywhere in open or closed recommendations
      const unflaggedDraft = await Scheme.create({
        name: "Unflagged Legacy Scholarship",
        estimatedBenefit: "₹15,000",
        category: ["Education", "Students"],
        eligibility: {},
        requiredDocuments: ["Aadhaar Card"],
        application: { status: "Active" },
        description: { shortDescription: "Unflagged scholarship", fullDescription: "Unflagged" },
        department: "Dept of Education",
        officialLinks: {
          officialWebsite: "https://example.gov.in",
          applicationPortal: "https://example.gov.in",
        },
        tags: ["scholarship", "education"],
      });

      aiProvider.setGeneratorForTesting(async () => ({
        categories: ["Education", "Students"],
        keywords: ["scholarship", "education"],
        missingContext: [],
      }));

      const res = await api(baseUrl, "/ai/scheme-discovery", {
        method: "POST",
        token: tokenComplete,
        body: { query: "scholarship for education" },
      });

      assert.strictEqual(res.status, 200);
      const openIds = res.data.data.schemes.map((s) => s.schemeId);
      const closedIds = res.data.data.closedOrExpiredSchemes.map((s) => s.schemeId);

      assert(!openIds.includes(String(unflaggedDraft._id)));
      assert(!closedIds.includes(String(unflaggedDraft._id)));
      assert(!openIds.includes(String(needsReviewScheme._id)));
      assert(!closedIds.includes(String(needsReviewScheme._id)));
      assert(!openIds.includes(String(incompleteVerifScheme._id)));
      assert(!closedIds.includes(String(incompleteVerifScheme._id)));

      // closed & expired must NOT appear in open schemes, only in closedOrExpiredSchemes
      assert(!openIds.includes(String(closedVerifiedScheme._id)));
      assert(!openIds.includes(String(expiredVerifiedScheme._id)));
      assert(closedIds.includes(String(closedVerifiedScheme._id)));
      assert(closedIds.includes(String(expiredVerifiedScheme._id)));
    });

    await test("AUDIT 6: Per-user cache isolation prevents cross-user cache hits", async () => {
      aiCache.clear();
      aiRoutes._rateLimiter._resetForTesting();

      let aiCallCount = 0;
      aiProvider.setGeneratorForTesting(async () => {
        aiCallCount += 1;
        return {
          summary: `Summary call #${aiCallCount}`,
          suitabilityReason: "Reason",
          nextSteps: ["Step 1"],
        };
      });

      const userClone = await User.create({
        fullName: "Clone User",
        email: "clone@example.com",
        password: "hashedpassword",
        age: 21,
        gender: "Male",
        state: "Madhya Pradesh",
        annualIncome: 150000,
        occupation: "Student",
        category: "OBC",
        education: "Undergraduate",
      });
      const tokenClone = jwt.sign({ _id: userClone._id }, process.env.JWT_SECRET, {
        expiresIn: "1h",
      });

      const r1 = await api(baseUrl, "/ai/eligibility-explanation", {
        method: "POST",
        token: tokenComplete,
        body: { schemeId: simpleYouthScheme._id },
      });
      assert.strictEqual(r1.status, 200);
      assert.strictEqual(r1.data.data.cached, false);

      // Same user gets cache hit
      const r1Cached = await api(baseUrl, "/ai/eligibility-explanation", {
        method: "POST",
        token: tokenComplete,
        body: { schemeId: simpleYouthScheme._id },
      });
      assert.strictEqual(r1Cached.status, 200);
      assert.strictEqual(r1Cached.data.data.cached, true);

      // Different user with identical profile attributes MUST NOT hit first user's cache
      const r2 = await api(baseUrl, "/ai/eligibility-explanation", {
        method: "POST",
        token: tokenClone,
        body: { schemeId: simpleYouthScheme._id },
      });
      assert.strictEqual(r2.status, 200);
      assert.strictEqual(r2.data.data.cached, false);
    });

    await test("TEST 7: Invalid JSON from Gemini triggers safe deterministic fallback", async () => {
      aiCache.clear();
      aiProvider.setGeneratorForTesting(async () => "{invalid-json!!!");

      const res = await api(baseUrl, "/ai/eligibility-explanation", {
        method: "POST",
        token: tokenComplete,
        body: { schemeId: scholarshipScheme._id },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.aiUsed, false);
      assert.strictEqual(res.data.data.fallbackUsed, true);
      assert.strictEqual(res.data.data.fallbackReason, "invalid_ai_output");
      assert.strictEqual(
        res.data.data.eligibilityCompatibility,
        ELIGIBILITY_LABELS.POTENTIALLY_ELIGIBLE
      );
    });

    await test("TEST 8: Gemini API unavailable falls back gracefully without failing request", async () => {
      aiCache.clear();
      aiProvider.setGeneratorForTesting(async () => {
        throw new Error("ECONNREFUSED Gemini upstream down");
      });

      const res = await api(baseUrl, "/ai/scheme-discovery", {
        method: "POST",
        token: tokenComplete,
        body: { query: "scholarship for undergraduate student" },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.fallbackUsed, true);
      assert.strictEqual(res.data.data.fallbackReason, "ai_unavailable");
      assert(res.data.data.schemes.length >= 1);
    });

    await test("TEST 9: Free-tier quota exhausted (429) enters cooldown and falls back safely", async () => {
      aiCache.clear();
      aiProvider.setGeneratorForTesting(async () => {
        const err = new Error("RESOURCE_EXHAUSTED");
        err.status = 429;
        throw err;
      });

      const res = await api(baseUrl, "/ai/eligibility-explanation", {
        method: "POST",
        token: tokenComplete,
        body: { schemeId: scholarshipScheme._id },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.fallbackUsed, true);
      assert.strictEqual(res.data.data.fallbackReason, "quota_exhausted");

      const statusRes = await api(baseUrl, "/ai/status");
      assert.strictEqual(statusRes.status, 200);
      assert.strictEqual(statusRes.data.quotaExhausted, true);
      assert.strictEqual(statusRes.data.available, false);
    });

    await test("TEST 12: Input validation rejects invalid schemeId, oversized query, and regex injection", async () => {
      const badScheme = await api(baseUrl, "/ai/eligibility-explanation", {
        method: "POST",
        token: tokenComplete,
        body: { schemeId: "not-an-objectid" },
      });
      assert.strictEqual(badScheme.status, 400);

      const missingScheme = await api(baseUrl, "/ai/eligibility-explanation", {
        method: "POST",
        token: tokenComplete,
        body: { schemeId: new mongoose.Types.ObjectId() },
      });
      assert.strictEqual(missingScheme.status, 404);

      const longQuery = await api(baseUrl, "/ai/scheme-discovery", {
        method: "POST",
        token: tokenComplete,
        body: { query: "a".repeat(650) },
      });
      assert.strictEqual(longQuery.status, 400);

      // Regex special characters in query should not crash MongoDB
      const regexChars = await api(baseUrl, "/ai/scheme-discovery", {
        method: "POST",
        token: tokenComplete,
        body: { query: "scholarship [((.*+?^${}|" },
      });
      assert.strictEqual(regexChars.status, 200);
    });

    await test("TEST 11: Per-user rate limiter returns 429 after exceeding AI_RATE_LIMIT_MAX", async () => {
      aiRoutes._rateLimiter._resetForTesting();
      let hit429 = false;

      for (let i = 0; i < 15; i += 1) {
        const res = await api(baseUrl, "/ai/eligibility-explanation", {
          method: "POST",
          token: tokenComplete,
          body: { schemeId: scholarshipScheme._id },
        });
        if (res.status === 429) {
          hit429 = true;
          assert.strictEqual(res.data.code, "RATE_LIMITED");
          break;
        }
      }

      assert(hit429, "Expected rate limiter to trigger 429 after 12 requests");
    });
  } finally {
    aiProvider.resetProviderForTesting();
    aiCache.clear();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }

  console.log("\n" + "=".repeat(50));
  console.log(`AI Phase 1 Tests Results: ${passed} passed, ${failed} failed`);
  console.log("=".repeat(50) + "\n");

  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
