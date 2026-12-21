/**
 * googleAuth.test.js
 *
 * Tests for ClaimIt Google OAuth integration + email/password regression checks:
 * - Unit tests for verifyGoogleCredential (valid token, missing client ID,
 *   invalid audience, wrong issuer, expired token, unverified email, invalid token)
 * - HTTP integration tests for POST /api/auth/google:
 *   1. New Google user signup (creates user, stores googleId, returns ClaimIt JWT)
 *   2. Existing Google user sign-in (reuses account, no duplicates)
 *   3. Existing email/password user signs in with Google (links googleId, preserves _id)
 *   4. Conflicting Google ID on existing email (rejected 409, does not overwrite)
 *   5. Invalid audience / expired / unverified / missing credential / missing client ID
 *   6. Simultaneous Google registration race condition (no duplicate users)
 *   7. Email/password registration & login regression + Google-only password login guard
 *   8. Protected route access (/api/users/me, /api/auth/me) using Google-issued JWT
 *
 * Run: node src/scripts/googleAuth.test.js (from back/)
 */

const assert = require("assert");
const http = require("http");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET = process.env.JWT_SECRET || "claimit_test_jwt_secret";
process.env.OTP_HASH_SECRET =
  process.env.OTP_HASH_SECRET || "claimit_test_otp_hmac_secret_32_bytes_ok";
const TEST_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_ID = TEST_CLIENT_ID;

const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_google_auth"
);

const User = require("../models/User.model");
const emailService = require("../services/email.service");
const { verifyGoogleCredential } = require("../services/googleAuth.service");
const {
  registerUser,
  verifyRegistrationOtp,
  loginUser,
  _internal: { createGoogleAuthHandler },
} = require("../controllers/auth.controller");
const authMiddleware = require("../middlewares/auth.middleware");
const { getMyProfile } = require("../controllers/user.controller");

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

function buildPayload(overrides = {}) {
  return {
    aud: TEST_CLIENT_ID,
    iss: "https://accounts.google.com",
    exp: Math.floor(Date.now() / 1000) + 3600,
    sub: "google-sub-12345",
    email: "googleuser@example.com",
    email_verified: true,
    name: "Google Test User",
    picture: "https://example.com/avatar.png",
    ...overrides,
  };
}

function buildTestServer(tokenClaimsMap) {
  const testApp = express();
  testApp.use(express.json());

  const googleHandler = createGoogleAuthHandler({
    verifier: (credential) =>
      verifyGoogleCredential(credential, {
        clientId: process.env.GOOGLE_CLIENT_ID,
        verifyFn: async (token) => {
          const entry = tokenClaimsMap.get(token);
          if (!entry) {
            throw new Error("Invalid token signature");
          }
          return typeof entry === "function" ? entry() : entry;
        },
      }),
  });

  testApp.post("/api/auth/register", registerUser);
  testApp.post("/api/auth/verify-otp", verifyRegistrationOtp);
  testApp.post("/api/auth/login", loginUser);
  testApp.post("/api/auth/google", googleHandler);
  testApp.get("/api/auth/me", authMiddleware, (req, res) => {
    res.status(200).json({ success: true, userId: req.user._id });
  });
  testApp.get("/api/users/me", authMiddleware, getMyProfile);

  return testApp;
}

async function run() {
  console.log("\n--- UNIT TESTS: Google ID Token Verification ---");

  await test("U1: Valid Google payload returns normalized verified identity", async () => {
    const result = await verifyGoogleCredential("valid-token", {
      clientId: TEST_CLIENT_ID,
      verifyFn: async () =>
        buildPayload({ email: "  Aarav.Sharma@Example.com  " }),
    });

    assert.strictEqual(result.googleId, "google-sub-12345");
    assert.strictEqual(result.email, "aarav.sharma@example.com");
    assert.strictEqual(result.emailVerified, true);
    assert.strictEqual(result.fullName, "Google Test User");
    assert.strictEqual(result.profilePicture, "https://example.com/avatar.png");
  });

  await test("U2: Missing GOOGLE_CLIENT_ID throws 503 configuration error", async () => {
    await assert.rejects(
      () =>
        verifyGoogleCredential("valid-token", {
          clientId: "",
          verifyFn: async () => buildPayload(),
        }),
      (err) => err.statusCode === 503 && err.code === "GOOGLE_AUTH_NOT_CONFIGURED"
    );
  });

  await test("U3: Invalid audience throws 401 INVALID_GOOGLE_AUDIENCE", async () => {
    await assert.rejects(
      () =>
        verifyGoogleCredential("bad-aud-token", {
          clientId: TEST_CLIENT_ID,
          verifyFn: async () => buildPayload({ aud: "other-client-id" }),
        }),
      (err) => err.statusCode === 401 && err.code === "INVALID_GOOGLE_AUDIENCE"
    );
  });

  await test("U4: Expired token throws 401 EXPIRED_GOOGLE_TOKEN", async () => {
    await assert.rejects(
      () =>
        verifyGoogleCredential("expired-token", {
          clientId: TEST_CLIENT_ID,
          verifyFn: async () =>
            buildPayload({ exp: Math.floor(Date.now() / 1000) - 60 }),
        }),
      (err) => err.statusCode === 401 && err.code === "EXPIRED_GOOGLE_TOKEN"
    );
  });

  await test("U5: Wrong issuer throws 401 INVALID_GOOGLE_ISSUER", async () => {
    await assert.rejects(
      () =>
        verifyGoogleCredential("bad-iss-token", {
          clientId: TEST_CLIENT_ID,
          verifyFn: async () => buildPayload({ iss: "https://evil.example.com" }),
        }),
      (err) => err.statusCode === 401 && err.code === "INVALID_GOOGLE_ISSUER"
    );
  });

  await test("U6: Unverified Google email throws 403 UNVERIFIED_GOOGLE_EMAIL", async () => {
    await assert.rejects(
      () =>
        verifyGoogleCredential("unverified-token", {
          clientId: TEST_CLIENT_ID,
          verifyFn: async () => buildPayload({ email_verified: false }),
        }),
      (err) => err.statusCode === 403 && err.code === "UNVERIFIED_GOOGLE_EMAIL"
    );
  });

  console.log("\n--- INTEGRATION TESTS: Google Auth & Account Linking ---");

  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();
  await User.syncIndexes();

  const tokenClaims = new Map();
  tokenClaims.set("tok-new-user", buildPayload({ sub: "sub-new-1", email: "new.google@example.com", name: "New Google User" }));
  tokenClaims.set("tok-bad-aud", buildPayload({ aud: "wrong-aud" }));
  tokenClaims.set("tok-expired", buildPayload({ exp: Math.floor(Date.now() / 1000) - 10 }));
  tokenClaims.set("tok-unverified", buildPayload({ sub: "sub-unv", email: "unv@example.com", email_verified: false }));
  tokenClaims.set("tok-race", buildPayload({ sub: "sub-race-99", email: "race.google@example.com", name: "Race User" }));

  const server = http.createServer(buildTestServer(tokenClaims));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  let newGoogleUserId;
  let newGoogleJwt;

  try {
    await test("TEST 1: New user signs up with Google -> created in MongoDB with googleId & JWT", async () => {
      const res = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-new-user" },
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.ok(res.data.token);
      assert.strictEqual(res.data.user.email, "new.google@example.com");
      assert.strictEqual(res.data.user.authProvider, "google");
      assert.strictEqual(res.data.user.emailVerified, true);

      const decoded = jwt.verify(res.data.token, process.env.JWT_SECRET);
      assert.strictEqual(String(decoded._id), String(res.data.user._id));

      const dbUser = await User.findById(res.data.user._id).lean();
      assert.strictEqual(dbUser.googleId, "sub-new-1");
      assert.strictEqual(dbUser.password, undefined);

      newGoogleUserId = String(res.data.user._id);
      newGoogleJwt = res.data.token;
    });

    await test("TEST 2: Existing Google user signs in again -> reuses account, no duplicates", async () => {
      const res = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-new-user" },
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(String(res.data.user._id), newGoogleUserId);
      const count = await User.countDocuments({ email: "new.google@example.com" });
      assert.strictEqual(count, 1);
    });

    await test("TEST 10: Protected routes (/auth/me & /users/me) work with Google JWT", async () => {
      const meRes = await api(baseUrl, "/auth/me", { token: newGoogleJwt });
      assert.strictEqual(meRes.status, 200);
      assert.strictEqual(String(meRes.data.userId), newGoogleUserId);

      const profileRes = await api(baseUrl, "/users/me", { token: newGoogleJwt });
      assert.strictEqual(profileRes.status, 200);
      assert.strictEqual(profileRes.data.user.email, "new.google@example.com");
      assert.strictEqual(profileRes.data.user.password, undefined);
    });

    await test("TEST 8 & 9 & 3: Local register/login work, and Google login links existing local account without duplicate", async () => {
      let capturedOtp = null;
      emailService.setTransporterForTesting({
        async sendMail(opts) {
          const m = String(opts.text || "").match(/\b(\d{6})\b/);
          if (m) capturedOtp = m[1];
          return { messageId: "google-local-otp", accepted: [opts.to] };
        },
      });

      const regRes = await api(baseUrl, "/auth/register", {
        method: "POST",
        body: {
          fullName: "Priya Local",
          email: "priya.local@example.com",
          password: "Password123!",
        },
      });
      assert.strictEqual(regRes.status, 201);
      assert.ok(capturedOtp);
      const localId = String(regRes.data.user._id);

      const verifyRes = await api(baseUrl, "/auth/verify-otp", {
        method: "POST",
        body: { email: "priya.local@example.com", otp: capturedOtp },
      });
      assert.strictEqual(verifyRes.status, 200);

      const loginRes = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "priya.local@example.com", password: "Password123!" },
      });
      assert.strictEqual(loginRes.status, 200);
      assert.ok(loginRes.data.token);

      // Now sign in via Google with the same verified email
      tokenClaims.set(
        "tok-link-priya",
        buildPayload({
          sub: "sub-priya-google",
          email: "priya.local@example.com",
          name: "Priya Google Name",
        })
      );

      const googleRes = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-link-priya" },
      });
      assert.strictEqual(googleRes.status, 200);
      assert.strictEqual(String(googleRes.data.user._id), localId);
      assert.strictEqual(googleRes.data.user.authProvider, "both");
      assert.strictEqual(googleRes.data.user.emailVerified, true);
      // Preserves existing fullName
      assert.strictEqual(googleRes.data.user.fullName, "Priya Local");

      const count = await User.countDocuments({ email: "priya.local@example.com" });
      assert.strictEqual(count, 1);

      // Local password login still works after linking
      const loginAgainRes = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "priya.local@example.com", password: "Password123!" },
      });
      assert.strictEqual(loginAgainRes.status, 200);
    });

    await test("Scenario D: Different Google sub on already-linked email is rejected (409)", async () => {
      tokenClaims.set(
        "tok-conflicting-sub",
        buildPayload({
          sub: "sub-different-attacker",
          email: "priya.local@example.com",
        })
      );

      const res = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-conflicting-sub" },
      });
      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.data.success, false);

      const dbUser = await User.findOne({ email: "priya.local@example.com" }).lean();
      assert.strictEqual(dbUser.googleId, "sub-priya-google");
    });

    await test("Google-only user attempting password login gets clear 401 instead of 500", async () => {
      const res = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "new.google@example.com", password: "anything" },
      });
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.data.success, false);
    });

    await test("TEST 4: Google token with invalid audience is rejected (401)", async () => {
      const res = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-bad-aud" },
      });
      assert.strictEqual(res.status, 401);
    });

    await test("TEST 5: Invalid or expired Google token is rejected (401)", async () => {
      const badSigRes = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tampered-token" },
      });
      assert.strictEqual(badSigRes.status, 401);

      const expRes = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-expired" },
      });
      assert.strictEqual(expRes.status, 401);
    });

    await test("TEST 6: Unverified Google email is rejected (403) and no account created", async () => {
      const res = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-unverified" },
      });
      assert.strictEqual(res.status, 403);
      const exists = await User.findOne({ email: "unv@example.com" });
      assert.strictEqual(exists, null);
    });

    await test("TEST 7: Missing GOOGLE_CLIENT_ID returns clear 503 configuration error", async () => {
      const prev = process.env.GOOGLE_CLIENT_ID;
      process.env.GOOGLE_CLIENT_ID = "";
      try {
        const res = await api(baseUrl, "/auth/google", {
          method: "POST",
          body: { credential: "tok-new-user" },
        });
        assert.strictEqual(res.status, 503);
        assert.strictEqual(res.data.code, "GOOGLE_AUTH_NOT_CONFIGURED");
      } finally {
        process.env.GOOGLE_CLIENT_ID = prev;
      }
    });

    await test("Concurrency: Simultaneous Google sign-ups create only 1 user", async () => {
      const [r1, r2] = await Promise.all([
        api(baseUrl, "/auth/google", {
          method: "POST",
          body: { credential: "tok-race" },
        }),
        api(baseUrl, "/auth/google", {
          method: "POST",
          body: { credential: "tok-race" },
        }),
      ]);

      assert.strictEqual(r1.status, 200);
      assert.strictEqual(r2.status, 200);
      assert.strictEqual(String(r1.data.user._id), String(r2.data.user._id));
      const count = await User.countDocuments({ email: "race.google@example.com" });
      assert.strictEqual(count, 1);
    });
  } finally {
    emailService.resetTransporter();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  }

  console.log(`\nGoogle Auth tests complete: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exitCode = 1;
}

run().catch((err) => {
  console.error("Fatal test error:", err);
  process.exit(1);
});
