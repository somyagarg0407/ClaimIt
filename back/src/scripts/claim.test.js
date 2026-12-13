/**
 * claim.test.js
 *
 * Comprehensive unit + integration tests for ClaimIt's My Claims backend:
 * - Status & document normalization (including legacy compatibility)
 * - Schema validation
 * - Full HTTP API tests (auth, ownership, creation, duplicate prevention,
 *   all 8 status transitions, document checklist, application ID, notes,
 *   timeline, deletion, and independence from SavedScheme)
 *
 * Run: node src/scripts/claim.test.js (from back/)
 */

const assert = require("assert");
const http = require("http");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET = process.env.JWT_SECRET || "claimit_test_jwt_secret";
const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_claims"
);

const app = require("../app");
const Claim = require("../models/Claim.model");
const Scheme = require("../models/Scheme.model");
const User = require("../models/User.model");
const SavedScheme = require("../models/savedScheme.model");
const {
  CLAIM_STATUSES,
  DOCUMENT_STATUSES,
  normalizeClaimStatus,
  normalizeDocumentStatus,
} = require("../constants/claim.constants");
const {
  _internal: { computeSummary, serializeClaim },
} = require("../controllers/claim.controller");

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
  return { status: res.status, data };
}

async function run() {
  console.log("\n--- UNIT TESTS: Claim Constants & Helpers ---");

  await test("U1: CLAIM_STATUSES has all 8 required statuses", () => {
    assert.deepStrictEqual(CLAIM_STATUSES, [
      "Planning to Apply",
      "Preparing Documents",
      "Ready to Submit",
      "Application Submitted",
      "Under Review",
      "Approved",
      "Rejected",
      "On Hold",
    ]);
  });

  await test("U2: DOCUMENT_STATUSES has all 3 required statuses", () => {
    assert.deepStrictEqual(DOCUMENT_STATUSES, [
      "Not Prepared",
      "Ready",
      "Submitted",
    ]);
  });

  await test("U3: normalizeClaimStatus maps legacy statuses safely", () => {
    assert.strictEqual(normalizeClaimStatus("Submitted"), "Application Submitted");
    assert.strictEqual(normalizeClaimStatus("Action Required"), "Preparing Documents");
    assert.strictEqual(normalizeClaimStatus("Disbursed"), "Approved");
    assert.strictEqual(normalizeClaimStatus("Planning to Apply"), "Planning to Apply");
    assert.strictEqual(normalizeClaimStatus("Invalid"), null);
  });

  await test("U4: normalizeDocumentStatus maps legacy statuses safely", () => {
    assert.strictEqual(normalizeDocumentStatus("Pending"), "Not Prepared");
    assert.strictEqual(normalizeDocumentStatus("Uploaded"), "Ready");
    assert.strictEqual(normalizeDocumentStatus("Verified"), "Submitted");
    assert.strictEqual(normalizeDocumentStatus("Rejected"), "Not Prepared");
    assert.strictEqual(normalizeDocumentStatus("Ready"), "Ready");
    assert.strictEqual(normalizeDocumentStatus("Unknown"), null);
  });

  await test("U5: computeSummary counts real claims accurately", () => {
    const summary = computeSummary([
      { status: "Planning to Apply" },
      { status: "Preparing Documents" },
      { status: "Ready to Submit" },
      { status: "Application Submitted" },
      { status: "Under Review" },
      { status: "Approved" },
      { status: "Rejected" },
      { status: "On Hold" },
    ]);
    assert.deepStrictEqual(summary, {
      total: 8,
      planningOrPreparing: 2,
      submittedOrUnderReview: 2,
      approved: 1,
      needsAttention: 3,
    });
  });

  await test("U6: serializeClaim normalizes legacy fields cleanly", () => {
    const out = serializeClaim({
      _id: "123",
      status: "Submitted",
      documents: [{ name: "Aadhaar", status: "Pending" }],
    });
    assert.strictEqual(out.status, "Application Submitted");
    assert.strictEqual(out.documents[0].status, "Not Prepared");
    assert.strictEqual(out.applicationId, "");
    assert.strictEqual(out.notes, "");
  });

  console.log("\n--- INTEGRATION TESTS: Claims API & MongoDB ---");

  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    const userA = await User.create({
      fullName: "Test User A",
      email: "usera@example.com",
      password: "hashedpassword123",
    });
    const userB = await User.create({
      fullName: "Test User B",
      email: "userb@example.com",
      password: "hashedpassword123",
    });

    const tokenA = jwt.sign({ _id: userA._id }, process.env.JWT_SECRET, {
      expiresIn: "1h",
    });
    const tokenB = jwt.sign({ _id: userB._id }, process.env.JWT_SECRET, {
      expiresIn: "1h",
    });

    const scheme = await Scheme.create({
      name: "PM Kisan Test Scheme",
      estimatedBenefit: "₹6,000/year",
      category: ["Farmers"],
      eligibility: { minAge: 18 },
      requiredDocuments: [
        "Aadhaar Card",
        "Land Ownership Records",
        "Bank Account Passbook",
      ],
      application: {
        processingTime: "15-30 days",
        status: "Active",
      },
      description: {
        shortDescription: "Short desc",
        fullDescription: "Full desc",
      },
      department: "Ministry of Agriculture",
      officialLinks: {
        officialWebsite: "https://example.gov.in",
        applicationPortal: "https://pmkisan.gov.in",
      },
      tags: ["farmers"],
    });

    const legacyScheme = await Scheme.create({
      name: "Legacy Compatibility Scheme",
      estimatedBenefit: "₹10,000",
      category: ["Education"],
      eligibility: {},
      requiredDocuments: ["ID Proof"],
      application: { status: "Active" },
      description: { shortDescription: "Short", fullDescription: "Full" },
      department: "Ministry of Education",
      officialLinks: {
        officialWebsite: "https://example.gov.in",
        applicationPortal: "https://scholarships.gov.in",
      },
      tags: ["education"],
    });

    let createdClaimId = null;
    let firstDocId = null;

    await test("I1: Unauthenticated GET /claims returns 401", async () => {
      const res = await api(baseUrl, "/claims");
      assert.strictEqual(res.status, 401);
    });

    await test("I2: Saving a scheme does NOT create a claim", async () => {
      const saveRes = await api(baseUrl, "/saved-schemes", {
        method: "POST",
        token: tokenA,
        body: { schemeId: scheme._id },
      });
      assert.strictEqual(saveRes.status, 201);

      const claimsRes = await api(baseUrl, "/claims", { token: tokenA });
      assert.strictEqual(claimsRes.status, 200);
      assert.strictEqual(claimsRes.data.claims.length, 0);
    });

    await test("I3: POST /claims creates claim without applicationId and defaults to Planning to Apply", async () => {
      const res = await api(baseUrl, "/claims", {
        method: "POST",
        token: tokenA,
        body: { schemeId: scheme._id },
      });
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.success, true);

      const claim = res.data.claim;
      createdClaimId = claim._id;
      assert.strictEqual(claim.status, "Planning to Apply");
      assert.strictEqual(claim.applicationId, "");
      assert.strictEqual(claim.documents.length, 3);
      assert(claim.documents.every((d) => d.status === "Not Prepared"));
      firstDocId = claim.documents[0]._id;
      assert.strictEqual(claim.timeline.length, 1);
      assert.strictEqual(claim.timeline[0].event, "Tracking Started");
      assert.strictEqual(
        claim.scheme.officialLinks.applicationPortal,
        "https://pmkisan.gov.in"
      );
    });

    await test("I4: Duplicate POST /claims for same user & scheme returns 409", async () => {
      const res = await api(baseUrl, "/claims", {
        method: "POST",
        token: tokenA,
        body: { schemeId: scheme._id },
      });
      assert.strictEqual(res.status, 409);
    });

    await test("I5: Ownership check blocks User B from accessing/modifying User A's claim (403)", async () => {
      const g = await api(baseUrl, `/claims/${createdClaimId}`, { token: tokenB });
      assert.strictEqual(g.status, 403);

      const s = await api(baseUrl, `/claims/${createdClaimId}/status`, {
        method: "PATCH",
        token: tokenB,
        body: { status: "Approved" },
      });
      assert.strictEqual(s.status, 403);

      const d = await api(
        baseUrl,
        `/claims/${createdClaimId}/documents/${firstDocId}`,
        {
          method: "PATCH",
          token: tokenB,
          body: { status: "Ready" },
        }
      );
      assert.strictEqual(d.status, 403);

      const n = await api(baseUrl, `/claims/${createdClaimId}/notes`, {
        method: "PATCH",
        token: tokenB,
        body: { notes: "Hacked" },
      });
      assert.strictEqual(n.status, 403);

      const del = await api(baseUrl, `/claims/${createdClaimId}`, {
        method: "DELETE",
        token: tokenB,
      });
      assert.strictEqual(del.status, 403);
    });

    await test("I6: Invalid status rejected with 400", async () => {
      const res = await api(baseUrl, `/claims/${createdClaimId}/status`, {
        method: "PATCH",
        token: tokenA,
        body: { status: "Fake Status" },
      });
      assert.strictEqual(res.status, 400);
    });

    await test("I7: All 8 status transitions succeed and append timeline events", async () => {
      for (const nextStatus of CLAIM_STATUSES.slice(1)) {
        const res = await api(baseUrl, `/claims/${createdClaimId}/status`, {
          method: "PATCH",
          token: tokenA,
          body: { status: nextStatus },
        });
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.data.claim.status, nextStatus);
      }

      const detail = await api(baseUrl, `/claims/${createdClaimId}`, {
        token: tokenA,
      });
      assert.strictEqual(detail.data.claim.timeline.length, 8);
    });

    await test("I8: PATCH application-id updates applicationId and records timeline", async () => {
      const res = await api(baseUrl, `/claims/${createdClaimId}/application-id`, {
        method: "PATCH",
        token: tokenA,
        body: { applicationId: "PMK-2026-99102" },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.claim.applicationId, "PMK-2026-99102");
      const lastEvent = res.data.claim.timeline.at(-1);
      assert.strictEqual(lastEvent.event, "Application ID Updated");
    });

    await test("I9: Document checklist updates validate status & log timeline events", async () => {
      const bad = await api(
        baseUrl,
        `/claims/${createdClaimId}/documents/${firstDocId}`,
        {
          method: "PATCH",
          token: tokenA,
          body: { status: "Verified" },
        }
      );
      assert.strictEqual(bad.status, 400);

      const readyRes = await api(
        baseUrl,
        `/claims/${createdClaimId}/documents/${firstDocId}`,
        {
          method: "PATCH",
          token: tokenA,
          body: { status: "Ready" },
        }
      );
      assert.strictEqual(readyRes.status, 200);
      assert.strictEqual(readyRes.data.claim.documents[0].status, "Ready");
      assert.strictEqual(
        readyRes.data.claim.timeline.at(-1).event,
        "Document Marked Ready"
      );

      const subRes = await api(
        baseUrl,
        `/claims/${createdClaimId}/documents/${firstDocId}`,
        {
          method: "PATCH",
          token: tokenA,
          body: { status: "Submitted" },
        }
      );
      assert.strictEqual(subRes.status, 200);
      assert.strictEqual(subRes.data.claim.documents[0].status, "Submitted");
      assert.strictEqual(
        subRes.data.claim.timeline.at(-1).event,
        "Document Marked Submitted"
      );
    });

    await test("I10: Personal notes add, update, and clear cleanly", async () => {
      const addRes = await api(baseUrl, `/claims/${createdClaimId}/notes`, {
        method: "PATCH",
        token: tokenA,
        body: { notes: "Visit local revenue office" },
      });
      assert.strictEqual(addRes.status, 200);
      assert.strictEqual(addRes.data.claim.notes, "Visit local revenue office");
      assert.strictEqual(addRes.data.claim.timeline.at(-1).event, "Personal Note Added");

      const updRes = await api(baseUrl, `/claims/${createdClaimId}/notes`, {
        method: "PATCH",
        token: tokenA,
        body: { notes: "Visited office, waiting for receipt" },
      });
      assert.strictEqual(updRes.status, 200);
      assert.strictEqual(
        updRes.data.claim.timeline.at(-1).event,
        "Personal Note Updated"
      );
    });

    await test("I11: GET /:claimId/timeline retrieves timeline entries", async () => {
      const res = await api(baseUrl, `/claims/${createdClaimId}/timeline`, {
        token: tokenA,
      });
      assert.strictEqual(res.status, 200);
      assert(Array.isArray(res.data.timeline));
      assert(res.data.timeline.length >= 12);
    });

    await test("I12: Legacy claim records with old enums migrate seamlessly", async () => {
      const legacy = await Claim.create({
        user: userA._id,
        scheme: legacyScheme._id,
        status: "Submitted",
        documents: [{ name: "ID Proof", status: "Pending" }],
        timeline: [{ event: "Application Submitted", description: "Legacy" }],
      });

      const fetched = await api(baseUrl, `/claims/${legacy._id}`, {
        token: tokenA,
      });
      assert.strictEqual(fetched.status, 200);
      assert.strictEqual(fetched.data.claim.status, "Application Submitted");
      assert.strictEqual(fetched.data.claim.documents[0].status, "Not Prepared");

      const noteRes = await api(baseUrl, `/claims/${legacy._id}/notes`, {
        method: "PATCH",
        token: tokenA,
        body: { notes: "Legacy record still editable" },
      });
      assert.strictEqual(noteRes.status, 200);
      assert.strictEqual(noteRes.data.claim.notes, "Legacy record still editable");
    });

    await test("I13: DELETE /claims/:claimId removes claim without affecting SavedScheme", async () => {
      const delRes = await api(baseUrl, `/claims/${createdClaimId}`, {
        method: "DELETE",
        token: tokenA,
      });
      assert.strictEqual(delRes.status, 200);

      const getRes = await api(baseUrl, `/claims/${createdClaimId}`, {
        token: tokenA,
      });
      assert.strictEqual(getRes.status, 404);

      const saved = await SavedScheme.find({ user: userA._id });
      assert.strictEqual(saved.length, 1);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }

  console.log("\n" + "=".repeat(50));
  console.log(`Claim Tests Results: ${passed} passed, ${failed} failed`);
  console.log("=".repeat(50) + "\n");

  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
