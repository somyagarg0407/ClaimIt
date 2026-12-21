/**
 * passwordReset.test.js
 *
 * Comprehensive unit + HTTP integration tests for:
 * - Password reset email template (ClaimIt branding, 15m expiry notice, fallback URL, XSS escaping)
 * - Password strength validation
 * - POST /api/auth/forgot-password (generic non-enumerating response, hashed token storage, 503 unconfigured guard)
 * - POST /api/auth/reset-password (token hash match, expiry, single-use replay prevention, bcrypt update,
 *   tokenVersion/session invalidation on prior JWTs, Google-user upgrade to authProvider='both')
 * - Endpoint rate limiting (429 RATE_LIMITED)
 *
 * Run: node src/scripts/passwordReset.test.js (from back/)
 */

const assert = require("assert");
const crypto = require("crypto");
const http = require("http");
const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET = process.env.JWT_SECRET || "claimit_test_jwt_secret";
process.env.CLIENT_URL = process.env.CLIENT_URL || "https://claimit.example";

const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_password_reset"
);

const User = require("../models/User.model");
const authRoutes = require("../routes/auth.routes");
const emailService = require("../services/email.service");
const { buildPasswordResetEmail } = require("../templates/emailTemplates");
const {
  _internal: { validatePasswordStrength, GENERIC_FORGOT_PASSWORD_MESSAGE },
} = require("../controllers/auth.controller");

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

function api(baseUrl, path, { method = "GET", body, token } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(`${baseUrl}${path}`);
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (payload) headers["Content-Length"] = Buffer.byteLength(payload);

    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: `${url.pathname}${url.search}`,
        method,
        headers,
      },
      (res) => {
        let raw = "";
        res.on("data", (c) => {
          raw += c;
        });
        res.on("end", () => {
          let data = null;
          try {
            data = raw ? JSON.parse(raw) : null;
          } catch {
            data = raw;
          }
          resolve({ status: res.statusCode, headers: res.headers, data });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function extractTokenFromEmail(mail) {
  const match = String(mail?.text || "").match(/token=([a-f0-9]+)/i);
  return match ? match[1] : null;
}

async function run() {
  console.log("\n--- Password Reset & Session Invalidation Tests ---");

  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  const testApp = express();
  testApp.use(express.json());
  testApp.use("/api/auth", authRoutes);

  const server = testApp.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  const sentEmails = [];

  try {
    await test("1. buildPasswordResetEmail renders ClaimIt branding, Reset Password CTA, 15m notice & escapes HTML", () => {
      const mail = buildPasswordResetEmail({
        userName: "<script>alert(1)</script>Asha",
        resetUrl: "/reset-password?token=abc123def4567890",
        expiresMinutes: 15,
      });
      assert.ok(mail.subject.includes("ClaimIt"));
      assert.ok(mail.html.includes("Reset Your Password"));
      assert.ok(mail.html.includes("Reset Password"));
      assert.ok(mail.html.includes("15 minutes"));
      assert.ok(mail.html.includes("https://claimit.example/reset-password?token=abc123def4567890"));
      assert.ok(!mail.html.includes("<script>"));
      assert.ok(mail.text.includes("https://claimit.example/reset-password?token=abc123def4567890"));
    });

    await test("2. validatePasswordStrength enforces length >= 8, letter, and number", () => {
      assert.ok(validatePasswordStrength("Abc123"));
      assert.ok(validatePasswordStrength("onlyletters"));
      assert.ok(validatePasswordStrength("12345678"));
      assert.equal(validatePasswordStrength("ClaimIt2026"), null);
    });

    await test("3. /forgot-password returns uniform 503 when email provider is unconfigured (no user enumeration)", async () => {
      emailService.resetTransporter();
      const res = await api(baseUrl, "/auth/forgot-password", {
        method: "POST",
        body: { email: "anyone@example.com" },
      });
      assert.equal(res.status, 503);
      assert.equal(res.data?.code, "EMAIL_NOT_CONFIGURED");
    });

    // Enable mock SMTP transporter capturing deliveries
    emailService.setTransporterForTesting({
      async sendMail(opts) {
        sentEmails.push(opts);
        return { messageId: "test-msg-id", accepted: [opts.to] };
      },
    });

    const passwordHash = await bcrypt.hash("OldPassword123", 10);
    const user = await User.create({
      fullName: "Reset Tester",
      email: "reset.user@example.com",
      password: passwordHash,
      authProvider: "local",
      emailVerified: true,
    });

    // Sign in with old password to acquire active session JWT
    const loginBefore = await api(baseUrl, "/auth/login", {
      method: "POST",
      body: { email: "reset.user@example.com", password: "OldPassword123" },
    });
    assert.equal(loginBefore.status, 200);
    const preResetJwt = loginBefore.data.token;
    assert.ok(preResetJwt);

    const meBefore = await api(baseUrl, "/auth/me", { token: preResetJwt });
    assert.equal(meBefore.status, 200);

    let capturedRawToken = null;

    await test("4. Scenario 1: Valid email stores SHA-256 hash (~15m TTL), sends email, and returns generic success", async () => {
      const beforeCount = sentEmails.length;
      const res = await api(baseUrl, "/auth/forgot-password", {
        method: "POST",
        body: { email: "  RESET.USER@example.com " },
      });
      assert.equal(res.status, 200);
      assert.equal(res.data?.message, GENERIC_FORGOT_PASSWORD_MESSAGE);
      assert.equal(sentEmails.length, beforeCount + 1);

      capturedRawToken = extractTokenFromEmail(sentEmails[sentEmails.length - 1]);
      assert.ok(capturedRawToken && capturedRawToken.length >= 64);

      const dbUser = await User.findById(user._id).select(
        "+passwordResetTokenHash +passwordResetExpiresAt"
      );
      const expectedHash = crypto
        .createHash("sha256")
        .update(capturedRawToken)
        .digest("hex");
      assert.equal(dbUser.passwordResetTokenHash, expectedHash);
      assert.notEqual(dbUser.passwordResetTokenHash, capturedRawToken);
      const ttlMs = dbUser.passwordResetExpiresAt.getTime() - Date.now();
      assert.ok(ttlMs > 13 * 60 * 1000 && ttlMs <= 15 * 60 * 1000 + 2000);
    });

    await test("5. Scenario 2: Unregistered email returns identical generic 200 response without sending email", async () => {
      const beforeCount = sentEmails.length;
      const res = await api(baseUrl, "/auth/forgot-password", {
        method: "POST",
        body: { email: "not.registered@example.com" },
      });
      assert.equal(res.status, 200);
      assert.equal(res.data?.message, GENERIC_FORGOT_PASSWORD_MESSAGE);
      assert.equal(sentEmails.length, beforeCount);
    });

    await test("6. Scenario 5 & 6: Weak password and mismatched confirmation are rejected without consuming token", async () => {
      const weakRes = await api(baseUrl, "/auth/reset-password", {
        method: "POST",
        body: {
          token: capturedRawToken,
          password: "weak",
          confirmPassword: "weak",
        },
      });
      assert.equal(weakRes.status, 400);
      assert.equal(weakRes.data?.code, "WEAK_PASSWORD");

      const mismatchRes = await api(baseUrl, "/auth/reset-password", {
        method: "POST",
        body: {
          token: capturedRawToken,
          password: "StrongPassword123",
          confirmPassword: "DifferentPassword123",
        },
      });
      assert.equal(mismatchRes.status, 400);
      assert.equal(mismatchRes.data?.code, "PASSWORD_MISMATCH");

      // Token hash should still exist
      const stillStored = await User.findById(user._id).select("+passwordResetTokenHash");
      assert.ok(stillStored.passwordResetTokenHash);
    });

    await test("7. Scenario 1 + Part 5: Resetting password updates bcrypt hash, invalidates prior JWTs, and permits login with new password", async () => {
      const resetRes = await api(baseUrl, "/auth/reset-password", {
        method: "POST",
        body: {
          token: capturedRawToken,
          password: "NewSecurePassword123",
          confirmPassword: "NewSecurePassword123",
        },
      });
      assert.equal(resetRes.status, 200);
      assert.equal(resetRes.data?.success, true);

      // Old JWT must now be rejected (tokenVersion incremented & passwordChangedAt updated)
      const meAfterReset = await api(baseUrl, "/auth/me", { token: preResetJwt });
      assert.equal(meAfterReset.status, 401);
      assert.equal(meAfterReset.data?.code, "SESSION_INVALIDATED");

      // Old password fails
      const oldLogin = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "reset.user@example.com", password: "OldPassword123" },
      });
      assert.equal(oldLogin.status, 401);

      // New password succeeds & new JWT accesses /auth/me
      const newLogin = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: {
          email: "reset.user@example.com",
          password: "NewSecurePassword123",
        },
      });
      assert.equal(newLogin.status, 200);
      assert.ok(newLogin.data.token);

      const meNew = await api(baseUrl, "/auth/me", { token: newLogin.data.token });
      assert.equal(meNew.status, 200);
    });

    await test("8. Scenario 4: Reusing an already-consumed reset token is rejected (400 INVALID_RESET_TOKEN)", async () => {
      const replayRes = await api(baseUrl, "/auth/reset-password", {
        method: "POST",
        body: {
          token: capturedRawToken,
          password: "AnotherPassword123",
          confirmPassword: "AnotherPassword123",
        },
      });
      assert.equal(replayRes.status, 400);
      assert.equal(replayRes.data?.code, "INVALID_RESET_TOKEN");
    });

    await test("9. Scenario 3: Expired reset token is rejected (400 EXPIRED_RESET_TOKEN) and cleared", async () => {
      const expiredRaw = crypto.randomBytes(32).toString("hex");
      const expiredHash = crypto.createHash("sha256").update(expiredRaw).digest("hex");
      await User.updateOne(
        { _id: user._id },
        {
          $set: {
            passwordResetTokenHash: expiredHash,
            passwordResetExpiresAt: new Date(Date.now() - 60 * 1000),
          },
        }
      );

      const res = await api(baseUrl, "/auth/reset-password", {
        method: "POST",
        body: {
          token: expiredRaw,
          password: "ValidPassword123",
          confirmPassword: "ValidPassword123",
        },
      });
      assert.equal(res.status, 400);
      assert.equal(res.data?.code, "EXPIRED_RESET_TOKEN");

      const cleaned = await User.findById(user._id).select("+passwordResetTokenHash");
      assert.equal(cleaned.passwordResetTokenHash, undefined);
    });

    await test("10. Google-only user resetting password upgrades authProvider to 'both' without breaking Google ID", async () => {
      const gUser = await User.create({
        fullName: "Google Linked",
        email: "google.linked@example.com",
        googleId: "google-sub-999",
        authProvider: "google",
        emailVerified: true,
      });

      await api(baseUrl, "/auth/forgot-password", {
        method: "POST",
        body: { email: "google.linked@example.com" },
      });
      const gToken = extractTokenFromEmail(sentEmails[sentEmails.length - 1]);
      assert.ok(gToken);

      const resetRes = await api(baseUrl, "/auth/reset-password", {
        method: "POST",
        body: {
          token: gToken,
          password: "HybridPassword123",
          confirmPassword: "HybridPassword123",
        },
      });
      assert.equal(resetRes.status, 200);

      const updated = await User.findById(gUser._id);
      assert.equal(updated.authProvider, "both");
      assert.equal(updated.googleId, "google-sub-999");

      const localLogin = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: {
          email: "google.linked@example.com",
          password: "HybridPassword123",
        },
      });
      assert.equal(localLogin.status, 200);
    });

    await test("11. Rate limiting blocks repeated forgot-password bursts (429 RATE_LIMITED)", async () => {
      let lastRes = null;
      // Already made 3 forgot-password requests from 127.0.0.1 above; limit default is 5
      for (let i = 0; i < 4; i += 1) {
        lastRes = await api(baseUrl, "/auth/forgot-password", {
          method: "POST",
          body: { email: "not.registered@example.com" },
        });
        if (lastRes.status === 429) break;
      }
      assert.equal(lastRes.status, 429);
      assert.equal(lastRes.data?.code, "RATE_LIMITED");
    });

    await test("12. Fail-closed middleware: legacy JWT (no tokenVersion) works when DB version is 0, rejects if passwordChangedAt is newer", async () => {
      const legacyUser = await User.create({
        fullName: "Legacy Session",
        email: "legacy.session@example.com",
        password: await bcrypt.hash("LegacyPass123", 10),
        authProvider: "local",
      });
      const legacyToken = jwt.sign({ _id: legacyUser._id }, process.env.JWT_SECRET, {
        expiresIn: "1d",
      });

      const okRes = await api(baseUrl, "/auth/me", { token: legacyToken });
      assert.equal(okRes.status, 200);

      await User.updateOne(
        { _id: legacyUser._id },
        { $set: { passwordChangedAt: new Date(Date.now() + 5000) } }
      );
      const staleRes = await api(baseUrl, "/auth/me", { token: legacyToken });
      assert.equal(staleRes.status, 401);
      assert.equal(staleRes.data?.code, "SESSION_INVALIDATED");
    });

    await test("13. Fail-closed middleware: rejects missing/malformed user ID or invalid tokenVersion claim with 401", async () => {
      const noIdToken = jwt.sign({ tokenVersion: 0 }, process.env.JWT_SECRET, {
        expiresIn: "1h",
      });
      const noIdRes = await api(baseUrl, "/auth/me", { token: noIdToken });
      assert.equal(noIdRes.status, 401);

      const badIdToken = jwt.sign({ _id: "not-an-object-id" }, process.env.JWT_SECRET, {
        expiresIn: "1h",
      });
      const badIdRes = await api(baseUrl, "/auth/me", { token: badIdToken });
      assert.equal(badIdRes.status, 401);

      const badVerToken = jwt.sign(
        { _id: user._id, tokenVersion: -2 },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
      );
      const badVerRes = await api(baseUrl, "/auth/me", { token: badVerToken });
      assert.equal(badVerRes.status, 401);
    });

    await test("14. Fail-closed middleware: rejects valid JWT for deleted user with 401 INVALID_SESSION", async () => {
      const tempUser = await User.create({
        fullName: "To Be Deleted",
        email: "deleted.session@example.com",
        password: await bcrypt.hash("DeletePass123", 10),
        authProvider: "local",
      });
      const tempLogin = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "deleted.session@example.com", password: "DeletePass123" },
      });
      assert.equal(tempLogin.status, 200);

      await User.deleteOne({ _id: tempUser._id });

      const deletedRes = await api(baseUrl, "/auth/me", {
        token: tempLogin.data.token,
      });
      assert.equal(deletedRes.status, 401);
      assert.equal(deletedRes.data?.code, "INVALID_SESSION");
    });

    await test("15. Fail-closed middleware: DB query failure returns 503 SERVICE_UNAVAILABLE without leaking internal errors", async () => {
      const originalFindById = User.findById;
      User.findById = () => ({
        select: () => ({
          lean: async () => {
            throw new Error("Simulated secret internal Mongo topology detail");
          },
        }),
      });
      try {
        const res = await api(baseUrl, "/auth/me", { token: preResetJwt });
        assert.equal(res.status, 503);
        assert.equal(res.data?.code, "SERVICE_UNAVAILABLE");
        assert.ok(!String(res.data?.message || "").includes("Simulated secret"));
      } finally {
        User.findById = originalFindById;
      }
    });
  } finally {
    emailService.resetTransporter();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();

    await test("16. Fail-closed middleware: disconnected MongoDB rejects protected routes with 503 SERVICE_UNAVAILABLE", async () => {
      const res = await api(baseUrl, "/auth/me", {
        token: jwt.sign({ _id: new mongoose.Types.ObjectId(), tokenVersion: 0 }, process.env.JWT_SECRET, {
          expiresIn: "1h",
        }),
      });
      assert.equal(res.status, 503);
      assert.equal(res.data?.code, "SERVICE_UNAVAILABLE");
    });

    await new Promise((resolve) => server.close(resolve));
  }

  console.log(`\nPassword Reset tests complete: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run();
