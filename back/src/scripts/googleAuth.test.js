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
const userRoutes = require("../routes/user.routes");
const userController = require("../controllers/user.controller");
const realApp = require("../app");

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

  const mockVerifier = (credential) =>
    verifyGoogleCredential(credential, {
      clientId: process.env.GOOGLE_CLIENT_ID,
      verifyFn: async (token) => {
        const entry = tokenClaimsMap.get(token);
        if (!entry) {
          throw new Error("Invalid token signature");
        }
        return typeof entry === "function" ? entry() : entry;
      },
    });

  const googleHandler = createGoogleAuthHandler({
    verifier: mockVerifier,
    defaultMode: "register",
  });
  userController._internal.setGoogleVerifierForTesting(mockVerifier);
  const googleLoginHandler = createGoogleAuthHandler({
    verifier: mockVerifier,
    fixedMode: "login",
  });
  const googleRegisterHandler = createGoogleAuthHandler({
    verifier: mockVerifier,
    fixedMode: "register",
  });

  testApp.post("/api/auth/register", registerUser);
  testApp.post("/api/auth/verify-otp", verifyRegistrationOtp);
  testApp.post("/api/auth/login", loginUser);
  testApp.post("/api/auth/google", googleHandler);
  testApp.post("/api/auth/google/login", googleLoginHandler);
  testApp.post("/api/auth/google/register", googleRegisterHandler);
  testApp.get("/api/auth/me", authMiddleware, (req, res) => {
    res.status(200).json({ success: true, userId: req.user._id });
  });
  testApp.use("/api/users", userRoutes);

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

  await test("U7 (Test H): Whitespace-only, missing, or non-string sub and empty email are rejected before trimming", async () => {
    for (const badSub of [undefined, null, 12345, "", "   ", "\t\n"]) {
      await assert.rejects(
        () =>
          verifyGoogleCredential("bad-sub-token", {
            clientId: TEST_CLIENT_ID,
            verifyFn: async () => buildPayload({ sub: badSub }),
          }),
        (err) => err.statusCode === 401 && err.code === "MISSING_GOOGLE_SUBJECT"
      );
    }

    for (const badEmail of [undefined, "", "   "]) {
      await assert.rejects(
        () =>
          verifyGoogleCredential("bad-email-token", {
            clientId: TEST_CLIENT_ID,
            verifyFn: async () => buildPayload({ email: badEmail }),
          }),
        (err) => err.statusCode === 400 && err.code === "MISSING_GOOGLE_EMAIL"
      );
    }
  });

  await test("U8 (Non-mocked OAuth2Client path): Malformed ID token hits real verifyIdToken and rejects with 401 INVALID_GOOGLE_TOKEN", async () => {
    await assert.rejects(
      () =>
        verifyGoogleCredential("not.a.valid.google.jwt", {
          clientId: TEST_CLIENT_ID,
        }),
      (err) => err.statusCode === 401 && err.code === "INVALID_GOOGLE_TOKEN"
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

      const { linkOrCreateGoogleUser } = require("../controllers/auth.controller")._internal;
      assert.strictEqual(typeof linkOrCreateGoogleUser, "function");
      const count = await User.countDocuments({ email: "priya.local@example.com" });
      assert.strictEqual(count, 1);

      const dbUserVerified = await User.findById(localId).lean();
      assert.ok(dbUserVerified.password);
      assert.strictEqual(dbUserVerified.tokenVersion, 0);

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

    await test("SEC-01 (TEST 1 & 2): Pending OTP local registration hijacked before Google sign-in strips attacker password & invalidates old tokens", async () => {
      emailService.setTransporterForTesting({
        async sendMail(opts) {
          return { messageId: "sec01-otp", accepted: [opts.to] };
        },
      });

      const victimEmail = "victim.prehijack@example.com";
      const attackerPassword = "AttackerPassword123!";
      const regRes = await api(baseUrl, "/auth/register", {
        method: "POST",
        body: {
          fullName: "Attacker Fake Name",
          email: victimEmail,
          password: attackerPassword,
        },
      });
      assert.strictEqual(regRes.status, 201);
      const pendingUserId = String(regRes.data.user._id);

      const pendingDbBefore = await User.findById(pendingUserId).lean();
      assert.strictEqual(pendingDbBefore.emailVerified, false);
      assert.strictEqual(pendingDbBefore.registrationOtpPending, true);
      assert.ok(pendingDbBefore.password);
      assert.strictEqual(pendingDbBefore.tokenVersion, 0);

      // Simulate an old/forged version-0 JWT minted before Google verification
      const stalePreLinkToken = jwt.sign(
        { _id: pendingUserId, tokenVersion: 0 },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
      );

      tokenClaims.set(
        "tok-victim-google",
        buildPayload({
          sub: "sub-victim-google-1",
          email: victimEmail,
          name: "Real Victim",
          picture: "https://example.com/victim.png",
        })
      );

      // Legitimate victim signs in with Google
      const gRes = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-victim-google" },
      });
      assert.strictEqual(gRes.status, 200);
      assert.strictEqual(gRes.data.success, true);
      assert.strictEqual(String(gRes.data.user._id), pendingUserId);
      assert.strictEqual(gRes.data.user.emailVerified, true);
      assert.strictEqual(gRes.data.user.authProvider, "google");
      assert.strictEqual(gRes.data.user.hasPassword, false);
      assert.strictEqual(gRes.data.user.password, undefined);
      assert.strictEqual(gRes.data.user.registrationOtpHash, undefined);
      assert.ok(gRes.data.token);

      const dbAfter = await User.findById(pendingUserId)
        .select("+registrationOtpHash +registrationOtpExpiresAt +passwordResetTokenHash")
        .lean();
      assert.strictEqual(dbAfter.emailVerified, true);
      assert.strictEqual(dbAfter.registrationOtpPending, false);
      assert.strictEqual(dbAfter.password, undefined);
      assert.strictEqual(dbAfter.authProvider, "google");
      assert.strictEqual(dbAfter.googleId, "sub-victim-google-1");
      assert.strictEqual(dbAfter.tokenVersion, 1);
      assert.strictEqual(dbAfter.registrationOtpHash, undefined);
      assert.strictEqual(dbAfter.registrationOtpExpiresAt, undefined);
      assert.strictEqual(dbAfter.passwordResetTokenHash, undefined);

      // Previously minted v0 JWT is rejected by protect middleware due to incremented tokenVersion
      const staleAccess = await api(baseUrl, "/users/me", { token: stalePreLinkToken });
      assert.strictEqual(staleAccess.status, 401);
      assert.strictEqual(staleAccess.data.code, "SESSION_INVALIDATED");

      // New Google JWT accesses protected route cleanly
      const validAccess = await api(baseUrl, "/users/me", { token: gRes.data.token });
      assert.strictEqual(validAccess.status, 200);
      assert.strictEqual(validAccess.data.user.email, victimEmail);

      // TEST 2: Attacker can NO LONGER log in with their pre-seeded password
      const attackerLogin = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: victimEmail, password: attackerPassword },
      });
      assert.strictEqual(attackerLogin.status, 401);
      assert.strictEqual(attackerLogin.data.success, false);
      assert.strictEqual(attackerLogin.data.token, undefined);

      // Victim continues to authenticate cleanly via Google
      const victimReLogin = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-victim-google" },
      });
      assert.strictEqual(victimReLogin.status, 200);
      assert.strictEqual(String(victimReLogin.data.user._id), pendingUserId);
    });

    await test("SEC-01 (TEST 5a): E11000 duplicate-key race recovery over pending unverified account strips password safely", async () => {
      const raceEmail = "race.prehijack@example.com";
      const attackerPassword = "RaceAttackerPassword123";
      emailService.setTransporterForTesting({
        async sendMail(opts) {
          return { messageId: "sec01-race-otp", accepted: [opts.to] };
        },
      });

      const regRes = await api(baseUrl, "/auth/register", {
        method: "POST",
        body: {
          fullName: "Race Attacker",
          email: raceEmail,
          password: attackerPassword,
        },
      });
      assert.strictEqual(regRes.status, 201);

      tokenClaims.set(
        "tok-race-prehijack",
        buildPayload({
          sub: "sub-race-prehijack-1",
          email: raceEmail,
          name: "Race Victim",
        })
      );

      // Force initial lookups in linkOrCreateGoogleUser to miss so execution enters User.create -> real MongoDB E11000 -> catch recovery
      const origFindOne = User.findOne.bind(User);
      let skippedLookups = 0;
      User.findOne = function patchedFindOne(filter, ...rest) {
        if (
          skippedLookups < 2 &&
          filter &&
          !filter.$or &&
          (filter.googleId === "sub-race-prehijack-1" || filter.email === raceEmail)
        ) {
          skippedLookups += 1;
          return Promise.resolve(null);
        }
        return origFindOne(filter, ...rest);
      };

      let googleRaceRes;
      try {
        googleRaceRes = await api(baseUrl, "/auth/google", {
          method: "POST",
          body: { credential: "tok-race-prehijack" },
        });
      } finally {
        User.findOne = origFindOne;
      }

      assert.strictEqual(skippedLookups, 2);
      assert.strictEqual(googleRaceRes.status, 200);
      assert.strictEqual(googleRaceRes.data.user.authProvider, "google");
      assert.strictEqual(googleRaceRes.data.user.emailVerified, true);
      assert.strictEqual(googleRaceRes.data.user.hasPassword, false);

      const dbRaceUser = await User.findOne({ email: raceEmail }).lean();
      assert.strictEqual(dbRaceUser.password, undefined);
      assert.strictEqual(dbRaceUser.registrationOtpPending, false);
      assert.strictEqual(dbRaceUser.authProvider, "google");
      assert.strictEqual(dbRaceUser.tokenVersion, 1);

      const attackerRetry = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: raceEmail, password: attackerPassword },
      });
      assert.strictEqual(attackerRetry.status, 401);
      assert.strictEqual(attackerRetry.data.token, undefined);
    });

    await test("SEC-01 (TEST 5b): Concurrent Google logins hitting unverified local account reach consistent password-free state", async () => {
      const concurrentEmail = "concurrent.unverified@example.com";
      const attackerPassword = "ConcurrentAttacker99";
      const bcrypt = require("bcrypt");
      await User.create({
        fullName: "Concurrent Pending",
        email: concurrentEmail,
        password: await bcrypt.hash(attackerPassword, 10),
        authProvider: "local",
        emailVerified: false,
        registrationOtpPending: false, // Unverified non-OTP legacy/unconfirmed account must also strip password
      });

      tokenClaims.set(
        "tok-concurrent-unverified",
        buildPayload({
          sub: "sub-concurrent-unv-1",
          email: concurrentEmail,
          name: "Concurrent Real User",
        })
      );

      const [r1, r2] = await Promise.all([
        api(baseUrl, "/auth/google", {
          method: "POST",
          body: { credential: "tok-concurrent-unverified" },
        }),
        api(baseUrl, "/auth/google", {
          method: "POST",
          body: { credential: "tok-concurrent-unverified" },
        }),
      ]);

      assert.strictEqual(r1.status, 200);
      assert.strictEqual(r2.status, 200);
      assert.strictEqual(String(r1.data.user._id), String(r2.data.user._id));
      assert.strictEqual(r1.data.user.authProvider, "google");
      assert.strictEqual(r2.data.user.authProvider, "google");
      assert.strictEqual(r1.data.user.hasPassword, false);
      assert.strictEqual(r2.data.user.hasPassword, false);

      const dbConcurrent = await User.findOne({ email: concurrentEmail }).lean();
      assert.strictEqual(dbConcurrent.password, undefined);
      assert.strictEqual(dbConcurrent.authProvider, "google");
      assert.strictEqual(dbConcurrent.emailVerified, true);
      assert.strictEqual(dbConcurrent.tokenVersion, 1);

      const attackerLogin = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: concurrentEmail, password: attackerPassword },
      });
      assert.strictEqual(attackerLogin.status, 401);
      assert.strictEqual(attackerLogin.data.token, undefined);
    });

    await test("SEC-01 (Retry Guard): Repeated conditional update failures abort safely without returning unlinked user or issuing JWT", async () => {
      const bcrypt = require("bcrypt");
      const conflictEmail = "retry.exhaust@example.com";
      const seededHash = await bcrypt.hash("OriginalSeedPass123", 10);
      const seededUser = await User.create({
        fullName: "Retry Exhaust User",
        email: conflictEmail,
        password: seededHash,
        authProvider: "local",
        emailVerified: false,
        registrationOtpPending: true,
        tokenVersion: 0,
      });

      tokenClaims.set(
        "tok-retry-exhaust",
        buildPayload({
          sub: "sub-retry-exhaust-1",
          email: conflictEmail,
          name: "Retry Exhaust Victim",
        })
      );

      const origFindOneAndUpdate = User.findOneAndUpdate.bind(User);
      let interceptedUpdates = 0;
      User.findOneAndUpdate = function patchedFindOneAndUpdate(filter, ...rest) {
        if (filter && String(filter._id) === String(seededUser._id)) {
          interceptedUpdates += 1;
          return Promise.resolve(null);
        }
        return origFindOneAndUpdate(filter, ...rest);
      };

      let res;
      try {
        res = await api(baseUrl, "/auth/google", {
          method: "POST",
          body: { credential: "tok-retry-exhaust" },
        });
      } finally {
        User.findOneAndUpdate = origFindOneAndUpdate;
      }

      assert.strictEqual(interceptedUpdates, 2);
      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.data.success, false);
      assert.strictEqual(res.data.code, "GOOGLE_LINK_CONFLICT");
      assert.strictEqual(res.data.token, undefined);
      assert.strictEqual(res.data.user, undefined);

      // Confirm DB state was not partially mutated
      const dbAfterFailure = await User.findById(seededUser._id).lean();
      assert.strictEqual(dbAfterFailure.password, seededHash);
      assert.strictEqual(dbAfterFailure.tokenVersion, 0);
      assert.strictEqual(dbAfterFailure.googleId, undefined);
      assert.strictEqual(dbAfterFailure.emailVerified, false);
      assert.strictEqual(dbAfterFailure.registrationOtpPending, true);
    });

    await test("Login vs Register (Req 1.5 #1-5, #7): Unregistered Google user rejected at login (404 ACCOUNT_NOT_FOUND, no JWT/DB record), then succeeds on register & subsequent login", async () => {
      const freshEmail = "brandnew.google.user@example.com";
      tokenClaims.set(
        "tok-brandnew-sep",
        buildPayload({
          sub: "sub-brandnew-sep-1",
          email: freshEmail,
          name: "Brand New Google",
        })
      );

      // Unregistered Google login via mode: "login" AND dedicated /auth/google/login route must fail
      const loginModeRes = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-brandnew-sep", mode: "login" },
      });
      assert.strictEqual(loginModeRes.status, 404);
      assert.strictEqual(loginModeRes.data.success, false);
      assert.strictEqual(loginModeRes.data.code, "ACCOUNT_NOT_FOUND");
      assert.strictEqual(
        loginModeRes.data.message,
        "No account found with this Google email. Please register first."
      );
      assert.strictEqual(loginModeRes.data.token, undefined);

      const dedicatedLoginRes = await api(baseUrl, "/auth/google/login", {
        method: "POST",
        body: { credential: "tok-brandnew-sep" },
      });
      assert.strictEqual(dedicatedLoginRes.status, 404);
      assert.strictEqual(dedicatedLoginRes.data.code, "ACCOUNT_NOT_FOUND");
      assert.strictEqual(dedicatedLoginRes.data.token, undefined);
      assert.strictEqual(await User.countDocuments({ email: freshEmail }), 0);

      // Issue 1 check: /auth/google/login MUST ignore mode: "register" override in body
      const loginOverrideAttempt = await api(baseUrl, "/auth/google/login", {
        method: "POST",
        body: { credential: "tok-brandnew-sep", mode: "register" },
      });
      assert.strictEqual(loginOverrideAttempt.status, 404);
      assert.strictEqual(loginOverrideAttempt.data.code, "ACCOUNT_NOT_FOUND");
      assert.strictEqual(loginOverrideAttempt.data.token, undefined);
      assert.strictEqual(await User.countDocuments({ email: freshEmail }), 0);

      // Issue 1 check: /auth/google/register MUST ignore mode: "login" override in body
      const regOverrideEmail = "fixedreg.override@example.com";
      tokenClaims.set(
        "tok-fixedreg-override",
        buildPayload({
          sub: "sub-fixedreg-override-1",
          email: regOverrideEmail,
          name: "Fixed Register User",
        })
      );
      const regOverrideRes = await api(baseUrl, "/auth/google/register", {
        method: "POST",
        body: { credential: "tok-fixedreg-override", mode: "login" },
      });
      assert.strictEqual(regOverrideRes.status, 200);
      assert.strictEqual(regOverrideRes.data.isNewUser, true);
      assert.strictEqual(regOverrideRes.data.user.email, regOverrideEmail);
      assert.ok(regOverrideRes.data.token);
      assert.strictEqual(await User.countDocuments({ email: regOverrideEmail }), 1);

      // Invalid mode rejected with 400 and no JWT
      const badModeRes = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-brandnew-sep", mode: "admin" },
      });
      assert.strictEqual(badModeRes.status, 400);
      assert.strictEqual(badModeRes.data.code, "INVALID_AUTH_MODE");
      assert.strictEqual(badModeRes.data.token, undefined);

      // Now register via mode: "register"
      const registerRes = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-brandnew-sep", mode: "register" },
      });
      assert.strictEqual(registerRes.status, 200);
      assert.strictEqual(registerRes.data.success, true);
      assert.strictEqual(registerRes.data.isNewUser, true);
      assert.strictEqual(registerRes.data.user.emailVerified, true);
      assert.strictEqual(registerRes.data.user.authProvider, "google");
      assert.ok(registerRes.data.token);
      assert.strictEqual(await User.countDocuments({ email: freshEmail }), 1);

      // Duplicate registration on existing email handles safely without duplicates
      const repeatRegisterRes = await api(baseUrl, "/auth/google/register", {
        method: "POST",
        body: { credential: "tok-brandnew-sep" },
      });
      assert.strictEqual(repeatRegisterRes.status, 200);
      assert.strictEqual(repeatRegisterRes.data.isNewUser, false);
      assert.strictEqual(
        String(repeatRegisterRes.data.user._id),
        String(registerRes.data.user._id)
      );
      assert.strictEqual(await User.countDocuments({ email: freshEmail }), 1);

      // Now Google Login succeeds for the registered account
      const afterRegLoginRes = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-brandnew-sep", mode: "login" },
      });
      assert.strictEqual(afterRegLoginRes.status, 200);
      assert.strictEqual(afterRegLoginRes.data.isNewUser, false);
      assert.ok(afterRegLoginRes.data.token);
    });

    await test("Login vs Register (SEC-01 & Verified Linking on mode: 'login'): Verified local links 'both', unverified pending strips password even on login mode", async () => {
      const bcrypt = require("bcrypt");
      // Verified local user logs in via Google (mode: "login") -> links Google & keeps password
      const verEmail = "verified.loginmode@example.com";
      const verPass = "VerifiedPass123!";
      await User.create({
        fullName: "Verified Local",
        email: verEmail,
        password: await bcrypt.hash(verPass, 10),
        authProvider: "local",
        emailVerified: true,
        registrationOtpPending: false,
      });
      tokenClaims.set(
        "tok-ver-loginmode",
        buildPayload({ sub: "sub-ver-loginmode", email: verEmail })
      );

      const verGoogleLogin = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-ver-loginmode", mode: "login" },
      });
      assert.strictEqual(verGoogleLogin.status, 200);
      assert.strictEqual(verGoogleLogin.data.user.authProvider, "both");
      assert.strictEqual(verGoogleLogin.data.user.hasPassword, true);

      // Unverified pending local user attempting Google login (mode: "login") -> strips attacker password (SEC-01)
      const pendingEmail = "pending.loginmode@example.com";
      const attackerPass = "PendingAttacker123!";
      await User.create({
        fullName: "Attacker Pending",
        email: pendingEmail,
        password: await bcrypt.hash(attackerPass, 10),
        authProvider: "local",
        emailVerified: false,
        registrationOtpPending: true,
        tokenVersion: 0,
      });
      tokenClaims.set(
        "tok-pending-loginmode",
        buildPayload({ sub: "sub-pending-loginmode", email: pendingEmail })
      );

      const secLoginRes = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-pending-loginmode", mode: "login" },
      });
      assert.strictEqual(secLoginRes.status, 200);
      assert.strictEqual(secLoginRes.data.user.authProvider, "google");
      assert.strictEqual(secLoginRes.data.user.hasPassword, false);

      const attackerRetry = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: pendingEmail, password: attackerPass },
      });
      assert.strictEqual(attackerRetry.status, 401);
      assert.strictEqual(attackerRetry.data.token, undefined);
    });

    await test("SEC-01 Remediation (Tests A, B, C, D, E, J): Secure pendingEmail OTP change, pre-verification Google/owner checks, atomic rollback, and JWT invalidation", async () => {
      userRoutes._rateLimitersForTesting.resetAll();
      const capturedOtps = new Map();
      let failMailDelivery = false;

      emailService.setTransporterForTesting({
        async sendMail(opts) {
          if (failMailDelivery) {
            throw new Error("Simulated SMTP outage during email change");
          }
          const m = String(opts.text || "").match(/\b(\d{6})\b/);
          if (m) capturedOtps.set(String(opts.to || "").toLowerCase(), m[1]);
          return { messageId: `ec-${capturedOtps.size}`, accepted: [opts.to] };
        },
      });

      const origGoogleEmail = "ec.orig.google@example.com";
      const pendingNewEmail = "ec.victim.new@example.com";
      const verifiedNewEmail = "ec.verified.new@example.com";
      const googleSub = "sub-ec-remediation-1";

      tokenClaims.set(
        "tok-ec-orig",
        buildPayload({
          sub: googleSub,
          email: origGoogleEmail,
          name: "EC Original User",
        })
      );

      // Initial Google account signup
      const signupRes = await api(baseUrl, "/auth/google/register", {
        method: "POST",
        body: { credential: "tok-ec-orig" },
      });
      assert.strictEqual(signupRes.status, 200);
      const userId = String(signupRes.data.user._id);
      const initialJwt = signupRes.data.token;

      // Rollback safety: if SMTP fails when requesting email change, neither pendingEmail nor co-submitted fullName persists
      failMailDelivery = true;
      const failChangeRes = await api(baseUrl, "/users/me", {
        method: "PUT",
        token: initialJwt,
        body: {
          fullName: "Rolled Back Name",
          email: pendingNewEmail,
          googleCredential: "tok-ec-orig",
        },
      });
      assert.strictEqual(failChangeRes.status, 502);
      assert.strictEqual(failChangeRes.data.code, "EMAIL_DELIVERY_FAILED");
      failMailDelivery = false;

      const dbAfterRollback = await User.findById(userId).lean();
      assert.strictEqual(dbAfterRollback.fullName, "EC Original User");
      assert.strictEqual(dbAfterRollback.email, origGoogleEmail);
      assert.strictEqual(dbAfterRollback.pendingEmail, undefined);

      // Test A: Google-linked account initiates email change -> staged in pendingEmail, primary email & emailVerified unchanged
      const changeRes = await api(baseUrl, "/users/me", {
        method: "PUT",
        token: initialJwt,
        body: { email: pendingNewEmail, googleCredential: "tok-ec-orig" },
      });
      assert.strictEqual(changeRes.status, 200);
      assert.strictEqual(changeRes.data.requiresEmailChangeOtp, true);
      assert.strictEqual(changeRes.data.pendingEmail, pendingNewEmail);
      assert.strictEqual(changeRes.data.user.email, origGoogleEmail);
      assert.strictEqual(changeRes.data.user.emailVerified, true);
      assert.strictEqual(changeRes.data.user.pendingEmail, pendingNewEmail);
      assert.ok(capturedOtps.get(pendingNewEmail));

      // Test B: Original Google account authenticates again BEFORE verification -> pendingEmail remains unverified & unpromoted
      const reAuthBeforeVerify = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-ec-orig" },
      });
      assert.strictEqual(reAuthBeforeVerify.status, 200);
      assert.strictEqual(String(reAuthBeforeVerify.data.user._id), userId);
      assert.strictEqual(reAuthBeforeVerify.data.user.email, origGoogleEmail);
      assert.strictEqual(reAuthBeforeVerify.data.user.pendingEmail, pendingNewEmail);

      const dbStillPending = await User.findById(userId).lean();
      assert.strictEqual(dbStillPending.email, origGoogleEmail);
      assert.strictEqual(dbStillPending.pendingEmail, pendingNewEmail);
      assert.strictEqual(dbStillPending.emailVerified, true);

      // Test C: Legitimate owner of pendingNewEmail can still register/claim their email via Google before User A verifies!
      tokenClaims.set(
        "tok-legit-owner-victim-new",
        buildPayload({
          sub: "sub-legit-owner-new-99",
          email: pendingNewEmail,
          name: "Real Owner Of New Email",
        })
      );
      const legitOwnerReg = await api(baseUrl, "/auth/google/register", {
        method: "POST",
        body: { credential: "tok-legit-owner-victim-new" },
      });
      assert.strictEqual(legitOwnerReg.status, 200);
      assert.strictEqual(legitOwnerReg.data.isNewUser, true);
      assert.strictEqual(legitOwnerReg.data.user.email, pendingNewEmail);
      assert.notStrictEqual(String(legitOwnerReg.data.user._id), userId);

      // User A can no longer verify into pendingNewEmail now that the real owner claimed it
      const stolenSwapAttempt = await api(baseUrl, "/users/me/email/verify-otp", {
        method: "POST",
        token: initialJwt,
        body: { otp: capturedOtps.get(pendingNewEmail) },
      });
      assert.strictEqual(stolenSwapAttempt.status, 409);
      assert.strictEqual(stolenSwapAttempt.data.code, "EMAIL_ALREADY_IN_USE");

      // Clear cooldown timestamp in DB for deterministic test speed, then request legitimate new email
      await User.updateOne({ _id: userId }, { $unset: { pendingEmailOtpLastSentAt: 1 } });

      const validChangeReq = await api(baseUrl, "/users/me", {
        method: "PUT",
        token: initialJwt,
        body: { email: verifiedNewEmail, googleCredential: "tok-ec-orig" },
      });
      assert.strictEqual(validChangeReq.status, 200);
      const newOtp = capturedOtps.get(verifiedNewEmail);
      assert.ok(newOtp);

      // Seed a stale passwordResetTokenHash to ensure primary email change clears old reset tokens
      await User.updateOne(
        { _id: userId },
        {
          $set: {
            passwordResetTokenHash: "stale-reset-hash",
            passwordResetExpiresAt: new Date(Date.now() + 60000),
          },
        }
      );

      // Test D & J: Completing OTP verification swaps primary email, clears pendingEmail & reset tokens, and rotates tokenVersion
      const verifyOtpRes = await api(baseUrl, "/users/me/email/verify-otp", {
        method: "POST",
        token: initialJwt,
        body: { otp: newOtp },
      });
      assert.strictEqual(verifyOtpRes.status, 200);
      assert.strictEqual(verifyOtpRes.data.verified, true);
      assert.strictEqual(verifyOtpRes.data.user.email, verifiedNewEmail);
      assert.strictEqual(verifyOtpRes.data.user.emailVerified, true);
      assert.strictEqual(verifyOtpRes.data.user.pendingEmail, null);
      assert.ok(verifyOtpRes.data.token);

      const dbAfterVerify = await User.findById(userId)
        .select("+pendingEmailOtpHash +passwordResetTokenHash")
        .lean();
      assert.strictEqual(dbAfterVerify.email, verifiedNewEmail);
      assert.strictEqual(dbAfterVerify.googleEmail, origGoogleEmail);
      assert.strictEqual(dbAfterVerify.tokenVersion, 1);
      assert.strictEqual(dbAfterVerify.pendingEmail, undefined);
      assert.strictEqual(dbAfterVerify.pendingEmailOtpHash, undefined);
      assert.strictEqual(dbAfterVerify.passwordResetTokenHash, undefined);

      // Prior v0 JWTs must now be invalidated (Test J)
      const oldJwtCheck = await api(baseUrl, "/users/me", { token: initialJwt });
      assert.strictEqual(oldJwtCheck.status, 401);
      assert.strictEqual(oldJwtCheck.data.code, "SESSION_INVALIDATED");

      const rotatedJwtCheck = await api(baseUrl, "/users/me", {
        token: verifyOtpRes.data.token,
      });
      assert.strictEqual(rotatedJwtCheck.status, 200);
      assert.strictEqual(rotatedJwtCheck.data.user.email, verifiedNewEmail);

      // Test E: Google authentication AFTER legitimate verified email change stays accessible without reverting verifiedNewEmail
      const googleAfterVerify = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-ec-orig" },
      });
      assert.strictEqual(googleAfterVerify.status, 200);
      assert.strictEqual(String(googleAfterVerify.data.user._id), userId);
      assert.strictEqual(googleAfterVerify.data.user.email, verifiedNewEmail);
      assert.strictEqual(googleAfterVerify.data.user.emailVerified, true);
    });

    await test("SEC-01 Remediation (Test F): Google identity mismatch vectors are rejected safely without verifying unowned emails", async () => {
      // F1: DB record matched by googleId has unverified mismatched email (e.g. legacy/tampered state) -> 409 GOOGLE_EMAIL_MISMATCH
      const f1User = await User.create({
        fullName: "Mismatch Unverified User",
        email: "victim.unverified.mismatch@example.com",
        googleId: "sub-mismatch-unv-1",
        authProvider: "google",
        emailVerified: false,
        registrationOtpPending: false,
      });
      tokenClaims.set(
        "tok-mismatch-f1",
        buildPayload({
          sub: "sub-mismatch-unv-1",
          email: "attacker.google.mismatch@example.com",
        })
      );
      const f1Res = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-mismatch-f1" },
      });
      assert.strictEqual(f1Res.status, 409);
      assert.strictEqual(f1Res.data.code, "GOOGLE_EMAIL_MISMATCH");
      assert.strictEqual(f1Res.data.token, undefined);
      const f1Db = await User.findById(f1User._id).lean();
      assert.strictEqual(f1Db.emailVerified, false);

      // F2: DB record matched by googleId has verified changed email AND recorded googleEmail,
      // but incoming token presents same googleId with a DIFFERENT third email -> 409 GOOGLE_EMAIL_MISMATCH
      await User.create({
        fullName: "Mismatch GoogleEmail User",
        email: "new.verified.f2@example.com",
        googleId: "sub-mismatch-f2",
        googleEmail: "original.google.f2@example.com",
        authProvider: "google",
        emailVerified: true,
        registrationOtpPending: false,
      });
      tokenClaims.set(
        "tok-mismatch-f2",
        buildPayload({
          sub: "sub-mismatch-f2",
          email: "different.third.f2@example.com",
        })
      );
      const f2Res = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-mismatch-f2" },
      });
      assert.strictEqual(f2Res.status, 409);
      assert.strictEqual(f2Res.data.code, "GOOGLE_EMAIL_MISMATCH");
      assert.strictEqual(f2Res.data.token, undefined);

      // F3: Account A changed email cleanly to new.f3@example.com, and Account B owns old.f3@example.com -> 409 GOOGLE_ACCOUNT_MISMATCH
      await User.create({
        fullName: "Account A F3",
        email: "new.f3@example.com",
        googleId: "sub-f3-a",
        googleEmail: "old.f3@example.com",
        authProvider: "google",
        emailVerified: true,
      });
      await User.create({
        fullName: "Account B F3",
        email: "old.f3@example.com",
        password: "HashedPasswordPlaceholder123!",
        authProvider: "local",
        emailVerified: true,
      });
      tokenClaims.set(
        "tok-mismatch-f3",
        buildPayload({ sub: "sub-f3-a", email: "old.f3@example.com" })
      );
      const f3Res = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "tok-mismatch-f3" },
      });
      assert.strictEqual(f3Res.status, 409);
      assert.strictEqual(f3Res.data.code, "GOOGLE_ACCOUNT_MISMATCH");
      assert.strictEqual(f3Res.data.token, undefined);
    });

    await test("SEC-01 Remediation (Tests G & I): Concurrent email-change verification, contested email race, OTP expiry, reuse, attempts lockout & cooldown", async () => {
      userRoutes._rateLimitersForTesting.resetAll();
      const otpsByEmail = new Map();
      emailService.setTransporterForTesting({
        async sendMail(opts) {
          const m = String(opts.text || "").match(/\b(\d{6})\b/);
          if (m) otpsByEmail.set(String(opts.to || "").toLowerCase(), m[1]);
          return { messageId: "race-ec-mail", accepted: [opts.to] };
        },
      });

      const bcrypt = require("bcrypt");
      const u1 = await User.create({
        fullName: "EC Race One",
        email: "ec.race1@example.com",
        password: await bcrypt.hash("PassWord123", 10),
        authProvider: "local",
        emailVerified: true,
      });
      const u2 = await User.create({
        fullName: "EC Race Two",
        email: "ec.race2@example.com",
        password: await bcrypt.hash("PassWord123", 10),
        authProvider: "local",
        emailVerified: true,
      });
      const u3 = await User.create({
        fullName: "EC Expiry User",
        email: "ec.expiry@example.com",
        password: await bcrypt.hash("PassWord123", 10),
        authProvider: "local",
        emailVerified: true,
      });

      const t1 = jwt.sign({ _id: u1._id, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });
      const t2 = jwt.sign({ _id: u2._id, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });
      const t3 = jwt.sign({ _id: u3._id, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });

      // Test I: Expired OTP, wrong attempts, cooldown & one-time use
      const req3 = await api(baseUrl, "/users/me", {
        method: "PUT",
        token: t3,
        body: { email: "ec.expiry.new@example.com", currentPassword: "PassWord123" },
      });
      assert.strictEqual(req3.status, 200);
      const otp3 = otpsByEmail.get("ec.expiry.new@example.com");
      assert.ok(otp3);

      // Cooldown check immediately after requesting OTP
      const cooldownHit = await api(baseUrl, "/users/me/email/resend-otp", {
        method: "POST",
        token: t3,
      });
      assert.strictEqual(cooldownHit.status, 429);
      assert.strictEqual(cooldownHit.data.code, "OTP_COOLDOWN");

      // Expired OTP rejected
      await User.updateOne(
        { _id: u3._id },
        { $set: { pendingEmailOtpExpiresAt: new Date(Date.now() - 5000) } }
      );
      const expiredVerify = await api(baseUrl, "/users/me/email/verify-otp", {
        method: "POST",
        token: t3,
        body: { otp: otp3 },
      });
      assert.strictEqual(expiredVerify.status, 400);
      assert.strictEqual(expiredVerify.data.code, "EXPIRED_OTP");

      // Resend after clearing cooldown, test wrong attempts lockout -> max attempts 429
      await User.updateOne({ _id: u3._id }, { $unset: { pendingEmailOtpLastSentAt: 1 } });
      const resendRes = await api(baseUrl, "/users/me/email/resend-otp", {
        method: "POST",
        token: t3,
      });
      assert.strictEqual(resendRes.status, 200);
      const freshOtp3 = otpsByEmail.get("ec.expiry.new@example.com");
      const wrongOtp3 = freshOtp3 === "000000" ? "111111" : "000000";

      for (let i = 0; i < 4; i += 1) {
        const wrongRes = await api(baseUrl, "/users/me/email/verify-otp", {
          method: "POST",
          token: t3,
          body: { otp: wrongOtp3 },
        });
        assert.strictEqual(wrongRes.status, 400);
        assert.strictEqual(wrongRes.data.code, "INVALID_OTP");
      }
      const lockedRes = await api(baseUrl, "/users/me/email/verify-otp", {
        method: "POST",
        token: t3,
        body: { otp: wrongOtp3 },
      });
      assert.strictEqual(lockedRes.status, 429);
      assert.strictEqual(lockedRes.data.code, "OTP_ATTEMPTS_EXCEEDED");

      // Test G1: Same user submits two concurrent verify-otp calls -> single-use guarantee (1 x 200, 1 x 400)
      await User.updateOne({ _id: u1._id }, { $unset: { pendingEmailOtpLastSentAt: 1 } });
      await api(baseUrl, "/users/me", {
        method: "PUT",
        token: t1,
        body: { email: "ec.singleuse@example.com", currentPassword: "PassWord123" },
      });
      const singleOtp = otpsByEmail.get("ec.singleuse@example.com");
      const [s1, s2] = await Promise.all([
        api(baseUrl, "/users/me/email/verify-otp", { method: "POST", token: t1, body: { otp: singleOtp } }),
        api(baseUrl, "/users/me/email/verify-otp", { method: "POST", token: t1, body: { otp: singleOtp } }),
      ]);
      const singleStatuses = [s1.status, s2.status].sort((a, b) => a - b);
      assert.deepStrictEqual(singleStatuses, [200, 400]);

      // Reusing OTP afterward fails cleanly
      const t1Rotated = s1.status === 200 ? s1.data.token : s2.data.token;
      const reuseRes = await api(baseUrl, "/users/me/email/verify-otp", {
        method: "POST",
        token: t1Rotated,
        body: { otp: singleOtp },
      });
      assert.strictEqual(reuseRes.status, 400);
      assert.strictEqual(reuseRes.data.code, "NO_PENDING_EMAIL_CHANGE");

      // Test G2: Two different users race to verify the SAME contested email -> exactly 1 succeeds (200) and 1 fails (409)
      const contestedEmail = "ec.contested@example.com";
      await api(baseUrl, "/users/me", {
        method: "PUT",
        token: t1Rotated,
        body: { email: contestedEmail, currentPassword: "PassWord123" },
      });
      const otpForU1 = otpsByEmail.get(contestedEmail);
      await api(baseUrl, "/users/me", {
        method: "PUT",
        token: t2,
        body: { email: contestedEmail, currentPassword: "PassWord123" },
      });
      const otpForU2 = otpsByEmail.get(contestedEmail);

      const [c1, c2] = await Promise.all([
        api(baseUrl, "/users/me/email/verify-otp", {
          method: "POST",
          token: t1Rotated,
          body: { otp: otpForU1 },
        }),
        api(baseUrl, "/users/me/email/verify-otp", {
          method: "POST",
          token: t2,
          body: { otp: otpForU2 },
        }),
      ]);
      const contestedStatuses = [c1.status, c2.status].sort((a, b) => a - b);
      assert.deepStrictEqual(contestedStatuses, [200, 409]);
      assert.strictEqual(await User.countDocuments({ email: contestedEmail }), 1);

      userRoutes._rateLimitersForTesting.resetAll();
    });

    await test("SEC-01 Concurrency (Case B) & Real app.js route wiring check", async () => {
      const bcrypt = require("bcrypt");
      const verConcurrentEmail = "ver.concurrent.caseb@example.com";
      await User.create({
        fullName: "Verified Concurrent",
        email: verConcurrentEmail,
        password: await bcrypt.hash("VerifiedCaseB123", 10),
        authProvider: "local",
        emailVerified: true,
        registrationOtpPending: false,
      });
      tokenClaims.set(
        "tok-ver-concurrent",
        buildPayload({ sub: "sub-ver-concurrent-1", email: verConcurrentEmail })
      );

      const [b1, b2] = await Promise.all([
        api(baseUrl, "/auth/google", { method: "POST", body: { credential: "tok-ver-concurrent" } }),
        api(baseUrl, "/auth/google", { method: "POST", body: { credential: "tok-ver-concurrent" } }),
      ]);
      assert.strictEqual(b1.status, 200);
      assert.strictEqual(b2.status, 200);
      assert.strictEqual(b1.data.user.authProvider, "both");
      assert.strictEqual(b2.data.user.authProvider, "both");
      assert.strictEqual(await User.countDocuments({ email: verConcurrentEmail }), 1);

      // Smoke test against full Express app.js (real rate limiter, CORS, security headers, error handler)
      const realSrv = http.createServer(realApp);
      await new Promise((resolve) => realSrv.listen(0, "127.0.0.1", resolve));
      const realBase = `http://127.0.0.1:${realSrv.address().port}/api`;
      try {
        const unauthVerify = await api(realBase, "/users/me/email/verify-otp", {
          method: "POST",
          body: { otp: "123456" },
        });
        assert.strictEqual(unauthVerify.status, 401);

        const badGoogleToken = await api(realBase, "/auth/google", {
          method: "POST",
          body: { credential: "malformed.token.on.real.app" },
        });
        assert.strictEqual(badGoogleToken.status, 401);
        assert.strictEqual(badGoogleToken.data.code, "INVALID_GOOGLE_TOKEN");
      } finally {
        await new Promise((resolve) => realSrv.close(resolve));
      }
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
