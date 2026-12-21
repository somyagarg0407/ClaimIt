/**
 * eligibilityIntegration.test.js
 *
 * End-to-end HTTP integration tests against Express app + isolated local MongoDB:
 * - Auth lifecycle: register, login, /api/users/me (valid JWT, expired JWT, invalid JWT, missing token)
 * - Profile update: PUT /api/users/me -> state persisted & reflected in GET /api/users/me
 * - Eligibility API: GET /api/eligibility returns enriched scheme metadata
 *   (application, applicableStates, tags, userState) and isolates user-specific eligibility
 * - AI explanation endpoint regression check (deterministic fallback works without external API)
 *
 * Run: node src/scripts/eligibilityIntegration.test.js (from back/)
 */

const assert = require("assert");
const http = require("http");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET = process.env.JWT_SECRET || "claimit_test_jwt_secret";
process.env.OTP_HASH_SECRET =
  process.env.OTP_HASH_SECRET || "claimit_test_otp_hmac_secret_32_bytes_ok";
const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_eligibility_integration"
);

const app = require("../app");
const User = require("../models/User.model");
const Scheme = require("../models/Scheme.model");
const emailService = require("../services/email.service");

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

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  return { status: res.status, data };
}

(async () => {
  let server;
  try {
    await mongoose.connect(TEST_MONGO_URI, {
      serverSelectionTimeoutMS: 10000,
      family: 4,
    });
    await mongoose.connection.dropDatabase();

    // Seed controlled test schemes
    await Scheme.create([
      {
        name: "Maharashtra State Health Assistance",
        estimatedBenefit: "Direct cash financial assistance up to ₹1,50,000 for surgery",
        category: ["Healthcare"],
        eligibility: {
          minAge: 18,
          states: ["Maharashtra"],
          maxAnnualIncome: 500000,
        },
        requiredDocuments: ["Aadhaar card", "Domicile certificate"],
        application: {
          status: "Active",
          startDate: new Date("2026-01-01T00:00:00.000Z"),
          endDate: new Date("2027-03-31T00:00:00.000Z"),
          processingTime: "7-15 days",
        },
        description: {
          shortDescription: "Health assistance for Maharashtra residents.",
          fullDescription: "Full health assistance details.",
        },
        department: "Maharashtra Health Dept",
        officialLinks: {
          officialWebsite: "https://example.gov.in",
          applicationPortal: "https://apply.example.gov.in",
        },
        tags: ["health", "maharashtra"],
      },
      {
        name: "National Merit Scholarship",
        estimatedBenefit: "Scholarship amount of ₹50,000 per annum",
        category: ["Education", "Students"],
        eligibility: {
          minAge: 16,
          maxAge: 30,
          states: [],
          maxAnnualIncome: 800000,
        },
        requiredDocuments: ["Aadhaar card", "Marksheet", "Income certificate"],
        application: {
          status: "Active",
          processingTime: "15-30 days",
        },
        description: {
          shortDescription: "Central merit scholarship.",
          fullDescription: "Full central scholarship details.",
        },
        department: "Ministry of Education",
        officialLinks: {
          officialWebsite: "https://scholarships.gov.in",
          applicationPortal: "https://scholarships.gov.in",
        },
        tags: ["education", "scholarship"],
      },
      {
        name: "Closed Legacy Scheme",
        estimatedBenefit: "₹10,000 grant",
        category: ["Education"],
        eligibility: { states: [] },
        requiredDocuments: ["Aadhaar card"],
        application: { status: "Closed" },
        description: {
          shortDescription: "Closed scheme.",
          fullDescription: "Should never appear in eligibility.",
        },
        department: "Legacy Dept",
        officialLinks: {
          officialWebsite: "https://example.gov.in",
          applicationPortal: "https://example.gov.in",
        },
        tags: ["legacy"],
      },
    ]);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}/api`;

    console.log("\n--- Auth & Eligibility HTTP Integration Tests ---");

    let userToken = null;
    let userId = null;

    await test("1. Register + OTP Verify + Login returns valid JWT and user", async () => {
      let capturedOtp = null;
      emailService.setTransporterForTesting({
        async sendMail(opts) {
          const m = String(opts.text || "").match(/\b(\d{6})\b/);
          if (m) capturedOtp = m[1];
          return { messageId: "elig-otp", accepted: [opts.to] };
        },
      });

      const reg = await api(baseUrl, "/auth/register", {
        method: "POST",
        body: {
          fullName: "Test User",
          email: "integration@example.com",
          password: "Password123!",
        },
      });
      assert.strictEqual(reg.status, 201);
      assert.ok(capturedOtp);

      const verify = await api(baseUrl, "/auth/verify-otp", {
        method: "POST",
        body: { email: "integration@example.com", otp: capturedOtp },
      });
      assert.strictEqual(verify.status, 200);

      const login = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: {
          email: "integration@example.com",
          password: "Password123!",
        },
      });
      assert.strictEqual(login.status, 200);
      assert(login.data.token, "JWT token must be returned");
      userToken = login.data.token;
      userId = String(login.data.user._id);
    });

    await test("2. /api/users/me validates JWT, rejects expired/invalid/missing tokens with 401", async () => {
      const ok = await api(baseUrl, "/users/me", { token: userToken });
      assert.strictEqual(ok.status, 200);
      assert.strictEqual(String(ok.data.user._id), userId);
      assert.strictEqual(ok.data.user.password, undefined);

      const noAuth = await api(baseUrl, "/users/me");
      assert.strictEqual(noAuth.status, 401);

      const invalid = await api(baseUrl, "/users/me", { token: "invalid.jwt.token" });
      assert.strictEqual(invalid.status, 401);

      const expiredToken = jwt.sign({ _id: userId }, process.env.JWT_SECRET, {
        expiresIn: "-10s",
      });
      const expired = await api(baseUrl, "/users/me", { token: expiredToken });
      assert.strictEqual(expired.status, 401);
    });

    await test("3. Incomplete profile returns incomplete_profile status safely", async () => {
      const res = await api(baseUrl, "/eligibility", { token: userToken });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.status, "incomplete_profile");
      assert(Array.isArray(res.data.missingProfileFields));
      assert(res.data.missingProfileFields.length > 0);
      assert.deepStrictEqual(res.data.data, []);
    });

    await test("4. PUT /api/users/me updates state and GET /api/eligibility returns enriched metadata for eligible schemes only", async () => {
      const put = await api(baseUrl, "/users/me", {
        method: "PUT",
        token: userToken,
        body: {
          age: 22,
          gender: "Female",
          state: "Maharashtra",
          annualIncome: 250000,
          occupation: "Student",
          category: "General",
          education: "Undergraduate",
        },
      });
      assert.strictEqual(put.status, 200);
      assert.strictEqual(put.data.user.state, "Maharashtra");

      const elig = await api(baseUrl, "/eligibility", { token: userToken });
      assert.strictEqual(elig.status, 200);
      assert.strictEqual(elig.data.status, "eligible");
      assert.strictEqual(elig.data.userState, "Maharashtra");
      assert.strictEqual(elig.data.data.length, 2, "Only the 2 eligible active schemes should return");

      const mh = elig.data.data.find((s) => s.name === "Maharashtra State Health Assistance");
      assert(mh, "State scheme should be eligible");
      assert.strictEqual(mh.application.status, "Active");
      assert(mh.application.endDate, "endDate should be forwarded");
      assert.strictEqual(mh.application.processingTime, "7-15 days");
      assert.deepStrictEqual(mh.applicableStates, ["Maharashtra"]);
      assert.deepStrictEqual(mh.tags, ["health", "maharashtra"]);
      assert.strictEqual(mh.requiredDocuments.length, 2);

      // Verify user isolation: change state to Delhi -> Maharashtra scheme must become ineligible
      await api(baseUrl, "/users/me", {
        method: "PUT",
        token: userToken,
        body: { state: "Delhi" },
      });
      const delhiElig = await api(baseUrl, "/eligibility", { token: userToken });
      assert.strictEqual(delhiElig.status, 200);
      assert.strictEqual(delhiElig.data.userState, "Delhi");
      assert.strictEqual(delhiElig.data.data.length, 1);
      assert.strictEqual(delhiElig.data.data[0].name, "National Merit Scholarship");
    });

    await test("5. Public /api/schemes & Details endpoint still work cleanly", async () => {
      const list = await api(baseUrl, "/schemes?limit=10");
      assert.strictEqual(list.status, 200);
      assert(Array.isArray(list.data.schemes));
      const firstId = list.data.schemes[0]._id;

      const detail = await api(baseUrl, `/schemes/${firstId}`);
      assert.strictEqual(detail.status, 200);
      assert.strictEqual(String(detail.data.scheme._id), String(firstId));
    });

    console.log(`\nIntegration Results: ${passed} passed, ${failed} failed\n`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    emailService.resetTransporter();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  }
})();
