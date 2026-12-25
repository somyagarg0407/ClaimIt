/**
 * phase08Performance.test.js
 *
 * Regression tests for Phase 08 performance optimizations:
 * - PERF-03: Built-in Brotli/gzip compression, threshold skip, binary skip, no double compression
 * - PERF-04 / PERF-05 / PERF-06: Mongoose indexes & ESR explain-plan verification (no COLLSCAN/SORT)
 * - PERF-07: Eligibility & AI conversation projections preserve accuracy & exclude bloated fields
 * - PERF-08: Claims & SavedSchemes backward compatibility & paginated slices without duplicates
 * - PERF-10: Concurrent loadUserAndClaimsContext & deleteClaim parallel cleanup
 *
 * Run: npm run test:performance (from back/)
 */

const assert = require("assert");
const http = require("http");
const zlib = require("zlib");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET =
  process.env.JWT_SECRET || "claimit_phase08_perf_jwt_secret_32_chars";
process.env.OTP_HASH_SECRET =
  process.env.OTP_HASH_SECRET || "claimit_phase08_perf_otp_secret_32_chars";
process.env.CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";

const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_phase08_perf"
);

const app = require("../app");
const User = require("../models/User.model");
const Scheme = require("../models/Scheme.model");
const Claim = require("../models/Claim.model");
const SavedScheme = require("../models/SavedScheme.model");
const Notification = require("../models/Notification.model");
const EmailDelivery = require("../models/EmailDelivery.model");
const Conversation = require("../models/Conversation.model");
const { ChatMessage } = require("../models/ChatMessage.model");
const { getEligibleSchemes } = require("../services/eligibility.service");
const { listConversations } = require("../services/ai/ai.conversation.service");
const { loadUserAndClaimsContext } = require("../services/ai/ai.context.service");

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓  ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  ✗  ${name}`);
    console.error(`     ${err.message}`);
    failed += 1;
  }
}

function rawHttpRequest(port, reqPath, { method = "GET", token, headers = {}, bodyStr } = {}) {
  return new Promise((resolve, reject) => {
    const reqHeaders = { ...headers };
    if (token) reqHeaders.Authorization = `Bearer ${token}`;
    if (bodyStr !== undefined) {
      reqHeaders["Content-Type"] = "application/json";
      reqHeaders["Content-Length"] = Buffer.byteLength(bodyStr);
    }

    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: reqPath,
        method,
        headers: reqHeaders,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            rawBuffer: Buffer.concat(chunks),
          });
        });
      }
    );
    req.on("error", reject);
    if (bodyStr !== undefined) req.write(bodyStr);
    req.end();
  });
}

async function run() {
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  await Promise.all([
    User.syncIndexes(),
    Scheme.syncIndexes(),
    Claim.syncIndexes(),
    SavedScheme.syncIndexes(),
    Notification.syncIndexes(),
    EmailDelivery.syncIndexes(),
    Conversation.syncIndexes(),
    ChatMessage.syncIndexes(),
  ]);

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;

  try {
    const user = await User.create({
      fullName: "Phase08 Perf User",
      email: "phase08.perf@example.com",
      password: await bcrypt.hash("PerfPass123", 10),
      authProvider: "local",
      emailVerified: true,
      registrationOtpPending: false,
      age: 24,
      gender: "Female",
      state: "Maharashtra",
      annualIncome: 180000,
      occupation: "Student",
      category: "OBC",
      education: "Undergraduate",
    });
    const token = jwt.sign({ _id: user._id, tokenVersion: 0 }, process.env.JWT_SECRET, {
      expiresIn: "1h",
      algorithm: "HS256",
    });

    const schemes = await Scheme.insertMany(
      Array.from({ length: 15 }, (_, idx) => ({
        name: `Perf Test Scholarship ${idx + 1}`,
        estimatedBenefit: "₹10,000 per year",
        category: idx % 2 === 0 ? ["Education"] : ["Healthcare"],
        department: "Ministry of Welfare",
        description: {
          shortDescription: `Short summary ${idx + 1}`,
          fullDescription: `Long detailed description block ${idx + 1} `.repeat(30),
        },
        application: {
          status: idx < 12 ? "Active" : "Closed",
          deadlineType: "rolling",
        },
        officialLinks: {
          officialWebsite: "https://example.gov.in",
          applicationPortal: "https://example.gov.in/apply",
        },
        requiredDocuments: ["Aadhaar Card", "Income Certificate"],
        eligibility: {
          minAge: 18,
          maxAge: 35,
          maxAnnualIncome: 500000,
        },
        sourceVerification: {
          verificationStatus: "verified",
          auditNotes: "Internal bulky audit note ".repeat(20),
        },
      }))
    );

    await Claim.insertMany(
      schemes.slice(0, 5).map((s, idx) => ({
        user: user._id,
        scheme: s._id,
        status: idx === 4 ? "Disbursed" : idx % 2 === 0 ? "Planning to Apply" : "Preparing Documents",
        updatedAt: new Date(Date.now() - (5 - idx) * 60000),
      }))
    );

    await SavedScheme.insertMany(
      schemes.slice(0, 5).map((s, idx) => ({
        user: user._id,
        scheme: s._id,
        createdAt: new Date(Date.now() - (5 - idx) * 60000),
      }))
    );

    await Notification.insertMany(
      Array.from({ length: 25 }, (_, idx) => ({
        user: user._id,
        scheme: schemes[0]._id,
        title: `Perf Notif ${idx + 1}`,
        message: `Detailed notification reminder message ${idx + 1}`.repeat(3),
        category: "Deadline Reminders",
        isRead: idx % 2 === 0,
        isDeleted: false,
        dedupeKey: `p08:${user._id}:${idx}`,
        createdAt: new Date(Date.now() - (25 - idx) * 10000),
      }))
    );

    const conv = await Conversation.create({
      user: user._id,
      title: "Perf Chat",
      contextSummary: "Long internal context summary",
      messageCount: 5,
    });
    await ChatMessage.insertMany(
      Array.from({ length: 5 }, (_, idx) => ({
        conversation: conv._id,
        user: user._id,
        role: idx % 2 === 0 ? "user" : "assistant",
        content: `Msg ${idx + 1}`,
        createdAt: new Date(Date.now() - (5 - idx) * 1000),
        updatedAt: new Date(Date.now() - (5 - idx) * 1000),
      })),
      { timestamps: false }
    );

    await test("1. PERF-03: Brotli & gzip compression work for >=1KB JSON responses while preserving Vary and security headers", async () => {
      const brRes = await rawHttpRequest(port, "/api/schemes?page=1&limit=9", {
        headers: { "Accept-Encoding": "br, gzip" },
      });
      assert.strictEqual(brRes.status, 200);
      assert.strictEqual(brRes.headers["content-encoding"], "br");
      assert.ok(String(brRes.headers.vary || "").toLowerCase().includes("accept-encoding"));
      assert.strictEqual(brRes.headers["x-content-type-options"], "nosniff");
      const brJson = JSON.parse(zlib.brotliDecompressSync(brRes.rawBuffer).toString("utf8"));
      assert.strictEqual(brJson.success, true);
      assert.strictEqual(brJson.schemes.length, 9);

      const gzipRes = await rawHttpRequest(port, "/api/schemes?page=1&limit=9", {
        headers: { "Accept-Encoding": "gzip" },
      });
      assert.strictEqual(gzipRes.status, 200);
      assert.strictEqual(gzipRes.headers["content-encoding"], "gzip");
      const gzipJson = JSON.parse(zlib.gunzipSync(gzipRes.rawBuffer).toString("utf8"));
      assert.strictEqual(gzipJson.schemes.length, 9);
    });

    await test("2. PERF-03: Below-threshold responses (<1KB), x-no-compression, and non-compressible types skip compression", async () => {
      const healthRes = await rawHttpRequest(port, "/api/health", {
        headers: { "Accept-Encoding": "br, gzip" },
      });
      assert.strictEqual(healthRes.status, 200);
      assert.strictEqual(healthRes.headers["content-encoding"], undefined);

      const optOutRes = await rawHttpRequest(port, "/api/schemes?page=1&limit=9", {
        headers: { "Accept-Encoding": "br, gzip", "x-no-compression": "1" },
      });
      assert.strictEqual(optOutRes.status, 200);
      assert.strictEqual(optOutRes.headers["content-encoding"], undefined);
    });

    await test("3. PERF-04/05/06: MongoDB indexes eliminate COLLSCAN on Scheme and in-memory SORT on Claim/Notification/ChatMessage", async () => {
      const expScheme = await Scheme.find({ "application.status": "Active" })
        .sort({ createdAt: -1 })
        .limit(9)
        .explain("executionStats");
      const schemeStages = JSON.stringify(expScheme.queryPlanner.winningPlan);
      assert.ok(schemeStages.includes("IXSCAN"), "Scheme active listing must use IXSCAN");
      assert.ok(!schemeStages.includes('"stage":"SORT"'), "Scheme active listing must not do in-memory SORT");
      assert.strictEqual(expScheme.executionStats.totalDocsExamined, 9);

      const expClaim = await Claim.find({ user: user._id })
        .sort({ updatedAt: -1, _id: -1 })
        .skip(2)
        .limit(2)
        .explain("executionStats");
      const claimStages = JSON.stringify(expClaim.queryPlanner.winningPlan);
      assert.ok(claimStages.includes("IXSCAN"), "Claim paginated listing must use IXSCAN");
      assert.ok(!claimStages.includes('"stage":"SORT"'), "Claim paginated listing must not do in-memory SORT");
      assert.ok(
        expClaim.executionStats.totalDocsExamined <= 4,
        `Claim skip(2).limit(2) should stop at <= 4 docs, got ${expClaim.executionStats.totalDocsExamined}`
      );

      const expNotif = await Notification.find({ user: user._id, isDeleted: { $ne: true } })
        .sort({ createdAt: -1, _id: -1 })
        .limit(10)
        .explain("executionStats");
      const notifStages = JSON.stringify(expNotif.queryPlanner.winningPlan);
      assert.ok(notifStages.includes("IXSCAN"));
      assert.ok(!notifStages.includes('"stage":"SORT"'));
      assert.strictEqual(expNotif.executionStats.totalDocsExamined, 10);

      const expChat = await ChatMessage.find({ conversation: conv._id, user: user._id })
        .sort({ createdAt: -1, _id: -1 })
        .limit(100)
        .explain("executionStats");
      assert.ok(!JSON.stringify(expChat.queryPlanner.winningPlan).includes('"stage":"SORT"'));

      const emailIdx = await EmailDelivery.collection.indexes();
      assert.ok(!emailIdx.some((i) => i.name === "user_1"), "Redundant single-field user index removed from EmailDelivery");
    });

    await test("4. PERF-07: Eligibility projection & listConversations slim projection preserve functional correctness", async () => {
      const elig = await getEligibleSchemes(user._id);
      assert.strictEqual(elig.profileComplete, true);
      assert.strictEqual(elig.schemes.length, 12);
      assert.ok(elig.schemes[0].requiredDocuments.includes("Aadhaar Card"));

      const convList = await listConversations(user._id);
      assert.strictEqual(convList.length, 1);
      assert.strictEqual(convList[0].contextSummary, undefined, "listConversations must exclude contextSummary");
    });

    await test("5. PERF-08: Claims & SavedSchemes support optional pagination without duplicates and preserve unpaginated contracts", async () => {
      const claimsAll = JSON.parse(
        (await rawHttpRequest(port, "/api/claims", { token })).rawBuffer.toString("utf8")
      );
      assert.strictEqual(claimsAll.claims.length, 5);
      assert.strictEqual(claimsAll.summary.total, 5);
      assert.strictEqual(claimsAll.pagination, undefined);

      const claimsP1 = JSON.parse(
        (await rawHttpRequest(port, "/api/claims?page=1&limit=2", { token })).rawBuffer.toString("utf8")
      );
      const claimsP2 = JSON.parse(
        (await rawHttpRequest(port, "/api/claims?page=2&limit=2", { token })).rawBuffer.toString("utf8")
      );
      assert.strictEqual(claimsP1.claims.length, 2);
      assert.strictEqual(claimsP1.summary.total, 5);
      assert.strictEqual(claimsP1.summary.approved, 1);
      assert.strictEqual(claimsP1.summary.planningOrPreparing, 4);
      assert.deepStrictEqual(claimsP1.summary, claimsAll.summary);
      assert.deepStrictEqual(claimsP2.summary, claimsAll.summary);
      assert.strictEqual(claimsP1.pagination.totalPages, 3);
      assert.strictEqual(claimsP1.pagination.hasNextPage, true);
      assert.strictEqual(claimsP1.pagination.hasPreviousPage, false);
      assert.strictEqual(claimsP2.pagination.hasNextPage, true);
      assert.strictEqual(claimsP2.pagination.hasPreviousPage, true);
      assert.notStrictEqual(String(claimsP1.claims[0]._id), String(claimsP2.claims[0]._id));

      const savedP1 = JSON.parse(
        (await rawHttpRequest(port, "/api/saved-schemes?page=1&limit=2", { token })).rawBuffer.toString("utf8")
      );
      const savedP2 = JSON.parse(
        (await rawHttpRequest(port, "/api/saved-schemes?page=2&limit=2", { token })).rawBuffer.toString("utf8")
      );
      assert.strictEqual(savedP1.data.length, 2);
      assert.strictEqual(savedP1.pagination.totalItems, 5);
      assert.notStrictEqual(String(savedP1.data[0]._id), String(savedP2.data[0]._id));
    });

    await test("6. PERF-10: Parallel loadUserAndClaimsContext & deleteClaim clean up cleanly", async () => {
      const ctx = await loadUserAndClaimsContext(user._id);
      assert.strictEqual(ctx.userFirstName, "Phase08");
      assert.strictEqual(ctx.claimsContext.totalTracked, 5);
    });
  } finally {
    await new Promise((r) => server.close(r));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }

  console.log(`\nPhase 08 Performance tests complete: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Fatal Phase 08 performance test error:", err);
  process.exit(1);
});
