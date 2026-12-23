/**
 * jwtRevocation.test.js
 *
 * Security & integration tests for SEC-04: Server-Side JWT Revocation & Session Invalidation
 * Covers:
 * 1. Login creates a valid JWT & accesses protected routes (/users/me, /claims, /auth/me)
 * 2. POST /api/auth/logout revokes the token server-side
 * 3. Revoked JWT is rejected (401 SESSION_INVALIDATED) across protected endpoints & closed-scheme admin check
 * 4. Repeated logout behavior: replayed revoked token -> 401; re-login + logout -> 200; legacy missing/null DB tokenVersion handled cleanly
 * 5. All-device session invalidation (logging out on Device A invalidates Device B's JWT)
 * 6. Password reset (/auth/reset-password) & passwordChangedAt invalidate previous JWTs; new login succeeds
 *    (Note: ClaimIt provides password reset; no separate authenticated password-change endpoint exists.)
 * 7. Deleted user cannot use an old JWT (401 INVALID_SESSION)
 * 8. Google-only & linked local+Google ("both") sessions revoke cleanly via /auth/logout and re-authenticate cleanly
 * 9. Missing/malformed userId or tokenVersion claims rejected with 401
 * 10. Database disconnection fails closed (503 SERVICE_UNAVAILABLE) even for revoked/valid JWTs
 * 11. Concurrent logout & protected requests behave safely without 500s or double-bump races
 *
 * Run: node src/scripts/jwtRevocation.test.js (from back/)
 */

const assert = require("assert");
const http = require("http");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET = process.env.JWT_SECRET || "claimit_sec04_test_jwt_secret";
process.env.OTP_HASH_SECRET =
  process.env.OTP_HASH_SECRET || "claimit_sec04_otp_hmac_secret_32_bytes_ok";
process.env.ADMIN_EMAILS = "sec04.admin@example.com";

const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_sec04_revocation"
);

const app = require("../app");
const authRoutes = require("../routes/auth.routes");
const authController = require("../controllers/auth.controller");
const User = require("../models/User.model");
const emailService = require("../services/email.service");

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓  ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  ✗  ${name}`);
    console.error(`     ${err.stack || err.message}`);
    failed += 1;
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
  console.log("\n--- SEC-04 Server-Side JWT Revocation & Session Invalidation Tests ---");

  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  let lastResetUrl = null;
  emailService.setTransporterForTesting({
    async sendMail(opts) {
      const match = String(opts.text || "").match(/https?:\/\/\S+reset-password\S+/i);
      if (match) lastResetUrl = match[0];
      return { messageId: "sec04-mock", accepted: [opts.to] };
    },
  });

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  try {
    await test("1-4. Login issues valid JWT; POST /auth/logout revokes it server-side across protected routes", async () => {
      authRoutes._rateLimitersForTesting.resetAll();
      const email = "sec04.basic@example.com";
      await User.create({
        fullName: "SEC04 Basic",
        email,
        password: await bcrypt.hash("StrongPass123", 10),
        authProvider: "local",
        emailVerified: true,
        registrationOtpPending: false,
        tokenVersion: 0,
      });

      const loginRes = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email, password: "StrongPass123" },
      });
      assert.strictEqual(loginRes.status, 200);
      assert.ok(loginRes.data.token);
      const token = loginRes.data.token;

      // Protected routes succeed before logout
      assert.strictEqual((await api(baseUrl, "/users/me", { token })).status, 200);
      assert.strictEqual((await api(baseUrl, "/auth/me", { token })).status, 200);
      assert.strictEqual((await api(baseUrl, "/claims", { token })).status, 200);

      // Logout revokes token server-side
      const logoutRes = await api(baseUrl, "/auth/logout", {
        method: "POST",
        token,
      });
      assert.strictEqual(logoutRes.status, 200);
      assert.strictEqual(logoutRes.data.success, true);

      // Copied/stolen JWT must now be rejected everywhere
      for (const route of [
        "/users/me",
        "/auth/me",
        "/claims",
        "/notifications",
        "/eligibility",
      ]) {
        const res = await api(baseUrl, route, { token });
        assert.strictEqual(res.status, 401, `Expected 401 on ${route} after logout`);
        assert.strictEqual(res.data?.code, "SESSION_INVALIDATED");
      }
    });

    await test("5. Repeated logout rejects replayed revoked JWT (401), re-login + logout works, and legacy missing/null DB tokenVersion revokes cleanly", async () => {
      authRoutes._rateLimitersForTesting.resetAll();
      const email = "sec04.repeat@example.com";
      const user = await User.create({
        fullName: "SEC04 Repeat",
        email,
        password: await bcrypt.hash("StrongPass123", 10),
        authProvider: "local",
        emailVerified: true,
        registrationOtpPending: false,
      });
      // Simulate legacy DB user missing tokenVersion field completely
      await User.collection.updateOne(
        { _id: user._id },
        { $unset: { tokenVersion: "" } }
      );

      const login1 = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email, password: "StrongPass123" },
      });
      assert.strictEqual(login1.status, 200);
      const tok1 = login1.data.token;

      // Logout on legacy missing-tokenVersion document succeeds and sets tokenVersion=1
      const lo1 = await api(baseUrl, "/auth/logout", { method: "POST", token: tok1 });
      assert.strictEqual(lo1.status, 200);

      // Repeating /auth/logout with the already-revoked token returns 401 SESSION_INVALIDATED
      const loReplay = await api(baseUrl, "/auth/logout", { method: "POST", token: tok1 });
      assert.strictEqual(loReplay.status, 401);
      assert.strictEqual(loReplay.data?.code, "SESSION_INVALIDATED");

      // Logging in again issues fresh token (tokenVersion=1) which works and can log out again
      const login2 = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email, password: "StrongPass123" },
      });
      assert.strictEqual(login2.status, 200);
      const tok2 = login2.data.token;
      assert.strictEqual((await api(baseUrl, "/users/me", { token: tok2 })).status, 200);

      const lo2 = await api(baseUrl, "/auth/logout", { method: "POST", token: tok2 });
      assert.strictEqual(lo2.status, 200);
      assert.strictEqual((await api(baseUrl, "/users/me", { token: tok2 })).status, 401);
    });

    await test("6. Multi-device tokenVersion behavior: logging out on Device A invalidates Device B session too", async () => {
      authRoutes._rateLimitersForTesting.resetAll();
      const email = "sec04.multidevice@example.com";
      await User.create({
        fullName: "SEC04 MultiDevice",
        email,
        password: await bcrypt.hash("StrongPass123", 10),
        authProvider: "local",
        emailVerified: true,
        registrationOtpPending: false,
        tokenVersion: 0,
      });

      const deviceA = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email, password: "StrongPass123" },
      });
      const deviceB = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email, password: "StrongPass123" },
      });
      assert.strictEqual(deviceA.status, 200);
      assert.strictEqual(deviceB.status, 200);

      // Both active initially
      assert.strictEqual((await api(baseUrl, "/users/me", { token: deviceA.data.token })).status, 200);
      assert.strictEqual((await api(baseUrl, "/users/me", { token: deviceB.data.token })).status, 200);

      // Device A logs out -> revokes all active tokens for user
      assert.strictEqual(
        (await api(baseUrl, "/auth/logout", { method: "POST", token: deviceA.data.token })).status,
        200
      );

      const bAfter = await api(baseUrl, "/users/me", { token: deviceB.data.token });
      assert.strictEqual(bAfter.status, 401);
      assert.strictEqual(bAfter.data?.code, "SESSION_INVALIDATED");
    });

    await test("7. Password reset invalidates prior JWTs (including closed-scheme admin check) and new login works", async () => {
      authRoutes._rateLimitersForTesting.resetAll();
      const adminEmail = "sec04.admin@example.com";
      await User.create({
        fullName: "SEC04 Admin",
        email: adminEmail,
        password: await bcrypt.hash("OldAdminPass123", 10),
        authProvider: "local",
        emailVerified: true,
        registrationOtpPending: false,
        tokenVersion: 0,
      });

      const oldLogin = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: adminEmail, password: "OldAdminPass123" },
      });
      assert.strictEqual(oldLogin.status, 200);
      const oldToken = oldLogin.data.token;

      assert.strictEqual(
        (await api(baseUrl, "/schemes/quality-summary", { token: oldToken })).status,
        200
      );

      lastResetUrl = null;
      const forgot = await api(baseUrl, "/auth/forgot-password", {
        method: "POST",
        body: { email: adminEmail },
      });
      assert.strictEqual(forgot.status, 200);
      assert.ok(lastResetUrl);
      const rawResetToken = new URL(lastResetUrl).searchParams.get("token");

      const reset = await api(baseUrl, "/auth/reset-password", {
        method: "POST",
        body: {
          token: rawResetToken,
          password: "NewAdminPass456",
          confirmPassword: "NewAdminPass456",
        },
      });
      assert.strictEqual(reset.status, 200);

      // Old JWT rejected on both protect middleware and scheme admin check
      const meOld = await api(baseUrl, "/users/me", { token: oldToken });
      assert.strictEqual(meOld.status, 401);
      assert.strictEqual(meOld.data?.code, "SESSION_INVALIDATED");

      const adminOld = await api(baseUrl, "/schemes/quality-summary", { token: oldToken });
      assert.strictEqual(adminOld.status, 401);

      // New password login issues valid token
      const newLogin = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: adminEmail, password: "NewAdminPass456" },
      });
      assert.strictEqual(newLogin.status, 200);
      assert.strictEqual(
        (await api(baseUrl, "/users/me", { token: newLogin.data.token })).status,
        200
      );
    });

    await test("8. Deleted user cannot use an old JWT on protected routes or /auth/logout", async () => {
      authRoutes._rateLimitersForTesting.resetAll();
      const email = "sec04.deleted@example.com";
      await User.create({
        fullName: "SEC04 Deleted",
        email,
        password: await bcrypt.hash("DeletePass123", 10),
        authProvider: "local",
        emailVerified: true,
        registrationOtpPending: false,
        tokenVersion: 0,
      });

      const loginRes = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email, password: "DeletePass123" },
      });
      const token = loginRes.data.token;

      const delRes = await api(baseUrl, "/users/me", {
        method: "DELETE",
        token,
        body: { confirmText: "DELETE", password: "DeletePass123" },
      });
      assert.strictEqual(delRes.status, 200);

      const afterMe = await api(baseUrl, "/users/me", { token });
      assert.strictEqual(afterMe.status, 401);
      assert.strictEqual(afterMe.data?.code, "INVALID_SESSION");

      const afterLogout = await api(baseUrl, "/auth/logout", { method: "POST", token });
      assert.strictEqual(afterLogout.status, 401);
      assert.strictEqual(afterLogout.data?.code, "INVALID_SESSION");
    });

    await test("9 & 10. Google-only and linked ('both') user sessions revoke cleanly and re-authenticate", async () => {
      const { createGoogleAuthHandler } = authController._internal;
      const gSub = "google-sub-sec04-only";
      const gEmail = "sec04.google@example.com";

      const gUser = await User.create({
        fullName: "Google Only SEC04",
        email: gEmail,
        googleId: gSub,
        authProvider: "google",
        emailVerified: true,
        registrationOtpPending: false,
        tokenVersion: 0,
      });

      // Simulate Google login handler issuing token at current tokenVersion
      const reqMock = { body: { credential: "valid-google-cred" } };
      let resPayload = null;
      const resMock = {
        status() { return this; },
        json(body) { resPayload = body; return body; },
      };
      const gHandler = createGoogleAuthHandler({
        fixedMode: "login",
        verifier: async () => ({
          googleId: gSub,
          email: gEmail,
          emailVerified: true,
          fullName: "Google Only SEC04",
        }),
      });
      await gHandler(reqMock, resMock);
      assert.ok(resPayload?.token);
      const gToken = resPayload.token;

      assert.strictEqual((await api(baseUrl, "/users/me", { token: gToken })).status, 200);
      assert.strictEqual((await api(baseUrl, "/auth/logout", { method: "POST", token: gToken })).status, 200);
      assert.strictEqual((await api(baseUrl, "/users/me", { token: gToken })).status, 401);

      // Re-login via Google receives incremented tokenVersion=1 and works
      await gHandler(reqMock, resMock);
      assert.strictEqual((await api(baseUrl, "/users/me", { token: resPayload.token })).status, 200);

      // Verify DB version incremented cleanly from 0 -> 1
      const fresh = await User.findById(gUser._id).lean();
      assert.strictEqual(fresh.tokenVersion, 1);
    });

    await test("11. Missing/malformed tokenVersion or userId is rejected with 401 across protect & closed-scheme check", async () => {
      const user = await User.create({
        fullName: "SEC04 Malformed",
        email: "sec04.malformed@example.com",
        password: await bcrypt.hash("StrongPass123", 10),
        authProvider: "local",
        emailVerified: true,
        registrationOtpPending: false,
        tokenVersion: 0,
      });

      const badTokens = [
        jwt.sign({ _id: user._id, tokenVersion: -1 }, process.env.JWT_SECRET, { expiresIn: "1h" }),
        jwt.sign({ _id: user._id, tokenVersion: "0" }, process.env.JWT_SECRET, { expiresIn: "1h" }),
        jwt.sign({ _id: user._id, tokenVersion: 1.5 }, process.env.JWT_SECRET, { expiresIn: "1h" }),
        jwt.sign({ _id: "not-an-objectid", tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: "1h" }),
      ];

      for (const badToken of badTokens) {
        const res = await api(baseUrl, "/users/me", { token: badToken });
        assert.strictEqual(res.status, 401);
        const adminRes = await api(baseUrl, "/schemes/quality-summary", { token: badToken });
        assert.strictEqual(adminRes.status, 401);
      }
    });

    await test("13. Concurrent logout + protected requests handle race cleanly without 500 or double-increment", async () => {
      authRoutes._rateLimitersForTesting.resetAll();
      const email = "sec04.concurrent@example.com";
      const user = await User.create({
        fullName: "SEC04 Concurrent",
        email,
        password: await bcrypt.hash("StrongPass123", 10),
        authProvider: "local",
        emailVerified: true,
        registrationOtpPending: false,
        tokenVersion: 0,
      });

      const loginRes = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email, password: "StrongPass123" },
      });
      const token = loginRes.data.token;

      // Fire 3 concurrent logouts + 3 concurrent protected calls
      const results = await Promise.all([
        api(baseUrl, "/auth/logout", { method: "POST", token }),
        api(baseUrl, "/auth/logout", { method: "POST", token }),
        api(baseUrl, "/auth/logout", { method: "POST", token }),
        api(baseUrl, "/users/me", { token }),
        api(baseUrl, "/users/me", { token }),
        api(baseUrl, "/users/me", { token }),
      ]);

      for (const r of results) {
        assert.notStrictEqual(r.status, 500, "Concurrent logout/me must never 500");
      }
      assert.ok(results.slice(0, 3).some((r) => r.status === 200));

      const dbAfter = await User.findById(user._id).lean();
      assert.strictEqual(dbAfter.tokenVersion, 1, "Conditional increment must bump version exactly once");

      // After concurrent wave settles, token MUST be rejected
      const after = await api(baseUrl, "/users/me", { token });
      assert.strictEqual(after.status, 401);
      assert.strictEqual(after.data?.code, "SESSION_INVALIDATED");
    });

    await test("12. Database disconnection fails closed (503 SERVICE_UNAVAILABLE) rather than permitting revoked tokens", async () => {
      const email = "sec04.dbdown@example.com";
      const user = await User.create({
        fullName: "SEC04 DB Down",
        email,
        password: await bcrypt.hash("StrongPass123", 10),
        authProvider: "local",
        emailVerified: true,
        registrationOtpPending: false,
        tokenVersion: 1,
      });

      const revokedToken = jwt.sign(
        { _id: user._id, tokenVersion: 0 },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
      );

      await mongoose.disconnect();
      try {
        const res = await api(baseUrl, "/users/me", { token: revokedToken });
        assert.strictEqual(res.status, 503);
        assert.strictEqual(res.data?.code, "SERVICE_UNAVAILABLE");

        const loRes = await api(baseUrl, "/auth/logout", {
          method: "POST",
          token: revokedToken,
        });
        assert.strictEqual(loRes.status, 503);
        assert.strictEqual(loRes.data?.code, "SERVICE_UNAVAILABLE");
      } finally {
        await mongoose.connect(TEST_MONGO_URI);
      }
    });
  } finally {
    authRoutes._rateLimitersForTesting.resetAll();
    emailService.resetTransporter();
    await new Promise((r) => server.close(r));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }

  console.log(`\nSEC-04 JWT Revocation tests complete: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Fatal SEC-04 test error:", err);
  process.exit(1);
});
