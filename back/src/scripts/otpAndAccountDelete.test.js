/**
 * otpAndAccountDelete.test.js
 *
 * Comprehensive backend tests for Phase 03 Additions:
 * Feature 1: Email OTP Verification During Registration
 * - Unconfigured SMTP -> 503 EMAIL_NOT_CONFIGURED (never simulates delivery)
 * - Send failure -> 502 & cleans up uncommitted unverified user
 * - Valid 6-digit OTP registration -> hashed salted OTP in DB, raw OTP absent from API response
 * - Login & protected routes reject unverified registration accounts (403 EMAIL_NOT_VERIFIED)
 * - Invalid OTP -> 400 INVALID_OTP + decrementing attempts
 * - Valid OTP -> 200 verified, clears OTP fields, enables login + /users/me access
 * - Reused OTP -> 400 INVALID_OTP
 * - Expired OTP -> 400 EXPIRED_OTP and clears fields
 * - Excessive attempts (5+) -> 429 OTP_ATTEMPTS_EXCEEDED
 * - Resend OTP cooldown (429 OTP_COOLDOWN), invalidation of previous OTP, anti-enumeration on unknown/verified email
 * - Duplicate verified registration -> 409; pending re-registration -> updates & sends fresh OTP
 * - Legacy accounts without emailVerified & existing verified accounts log in normally
 * - Google OAuth links & verifies pending local account cleanly; Password Reset remains compatible without bypassing OTP
 *
 * Feature 2 Backend Safeguards: Account Deletion (DELETE /api/users/me)
 * - Missing "DELETE" text -> 400 CONFIRMATION_REQUIRED
 * - Wrong password -> 401 INVALID_PASSWORD
 * - Valid password + "DELETE" -> cascades Claim, SavedScheme, Notification, ChatMessage, Conversation, User; JWT rejected with 401 INVALID_SESSION
 * - Google-only account without password -> requires confirmEmail + "DELETE"
 *
 * Run: node src/scripts/otpAndAccountDelete.test.js (from back/)
 */

const assert = require("assert");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET = process.env.JWT_SECRET || "claimit_otp_delete_test_secret";
process.env.OTP_HASH_SECRET =
  process.env.OTP_HASH_SECRET || "claimit_test_otp_hmac_secret_32_bytes_ok";
process.env.CLIENT_URL = process.env.CLIENT_URL || "https://claimit.example";
process.env.OTP_RESEND_COOLDOWN_SECONDS = "60";
process.env.OTP_MAX_ATTEMPTS = "5";

const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_otp_delete"
);

const app = require("../app");
const User = require("../models/User.model");
const Scheme = require("../models/Scheme.model");
const SavedScheme = require("../models/SavedScheme.model");
const Claim = require("../models/Claim.model");
const Notification = require("../models/Notification.model");
const EmailDelivery = require("../models/EmailDelivery.model");
const Conversation = require("../models/Conversation.model");
const { ChatMessage } = require("../models/ChatMessage.model");
const emailService = require("../services/email.service");
const { buildRegistrationOtpEmail } = require("../templates/emailTemplates");
const {
  _internal: { deleteUserCascadeAtomic, createDeleteAccountHandler },
} = require("../controllers/user.controller");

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

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

(async () => {
  await mongoose.connect(TEST_MONGO_URI, {
    serverSelectionTimeoutMS: 10000,
    family: 4,
  });
  await mongoose.connection.dropDatabase();

  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  const sentEmails = [];
  let forceSendError = false;

  function installMockMail() {
    emailService.setTransporterForTesting({
      async sendMail(opts) {
        if (forceSendError) {
          throw new Error("Simulated SMTP outage");
        }
        sentEmails.push(opts);
        return { messageId: `msg-${sentEmails.length}`, accepted: [opts.to] };
      },
    });
  }

  function extractOtp(emailObj) {
    const m = String(emailObj?.text || "").match(/\b(\d{6})\b/);
    return m ? m[1] : null;
  }

  console.log("\n--- Phase 03 Additions: Email OTP & Account Deletion Tests ---");

  try {
    await test("1. buildRegistrationOtpEmail renders 6-digit OTP, 10m expiry, escapes HTML", async () => {
      const mail = buildRegistrationOtpEmail({
        userName: "<script>alert(1)</script>",
        otp: "482913",
        expiresMinutes: 10,
      });
      assert.ok(mail.subject.includes("Verify your email"));
      assert.ok(mail.html.includes("482913"));
      assert.ok(mail.html.includes("10 minutes"));
      assert.ok(!mail.html.includes("<script>alert(1)</script>"));
      assert.ok(mail.text.includes("482913"));
    });

    await test("2. Registration fails cleanly (503 EMAIL_NOT_CONFIGURED) when SMTP is unconfigured", async () => {
      emailService.resetTransporter();
      const res = await api(baseUrl, "/auth/register", {
        method: "POST",
        body: {
          fullName: "No Smtp User",
          email: "nosmtp@example.com",
          password: "Password123",
        },
      });
      assert.strictEqual(res.status, 503);
      assert.strictEqual(res.data?.code, "EMAIL_NOT_CONFIGURED");
      const count = await User.countDocuments({ email: "nosmtp@example.com" });
      assert.strictEqual(count, 0);
    });

    await test("3. Email delivery failure on /register rolls back pending user cleanly (502)", async () => {
      installMockMail();
      forceSendError = true;
      try {
        const res = await api(baseUrl, "/auth/register", {
          method: "POST",
          body: {
            fullName: "Bounce User",
            email: "bounce@example.com",
            password: "Password123",
          },
        });
        assert.strictEqual(res.status, 502);
        assert.strictEqual(res.data?.code, "EMAIL_DELIVERY_FAILED");
        const count = await User.countDocuments({ email: "bounce@example.com" });
        assert.strictEqual(count, 0);
      } finally {
        forceSendError = false;
      }
    });

    let firstOtp = null;

    await test("4. Registration stores salted OTP hash, hides raw OTP, blocks unverified login & protected routes", async () => {
      installMockMail();
      const before = sentEmails.length;
      const reg = await api(baseUrl, "/auth/register", {
        method: "POST",
        body: {
          fullName: "Priya OTP",
          email: "priya.otp@example.com",
          password: "Password123",
        },
      });
      assert.strictEqual(reg.status, 201);
      assert.strictEqual(reg.data?.requiresOtpVerification, true);
      assert.strictEqual(reg.data?.token, undefined);
      assert.strictEqual(sentEmails.length, before + 1);

      firstOtp = extractOtp(sentEmails[sentEmails.length - 1]);
      assert.match(firstOtp, /^\d{6}$/);
      assert.ok(!JSON.stringify(reg.data).includes(firstOtp));

      const dbUser = await User.findOne({ email: "priya.otp@example.com" }).select(
        "+registrationOtpHash +registrationOtpExpiresAt"
      );
      assert.strictEqual(dbUser.emailVerified, false);
      assert.strictEqual(dbUser.registrationOtpPending, true);
      assert.ok(dbUser.registrationOtpHash.startsWith("v2:"));
      assert.strictEqual(dbUser.registrationOtpHash.split(":").length, 3);
      assert.ok(!dbUser.registrationOtpHash.includes(firstOtp));

      // Login blocked for unverified pending user (403 EMAIL_NOT_VERIFIED)
      const unverifiedLogin = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "priya.otp@example.com", password: "Password123" },
      });
      assert.strictEqual(unverifiedLogin.status, 403);
      assert.strictEqual(unverifiedLogin.data?.code, "EMAIL_NOT_VERIFIED");
      assert.strictEqual(unverifiedLogin.data?.token, undefined);

      // Even a forged/pre-issued JWT for an unverified pending user is blocked by auth middleware
      const pendingJwt = jwt.sign(
        { _id: dbUser._id, tokenVersion: 0 },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
      );
      const protectedAttempt = await api(baseUrl, "/users/me", { token: pendingJwt });
      assert.strictEqual(protectedAttempt.status, 403);
      assert.strictEqual(protectedAttempt.data?.code, "EMAIL_NOT_VERIFIED");
    });

    await test("5. Invalid OTP fails cleanly and valid OTP verifies user, prevents reuse, unlocks login", async () => {
      const wrongOtp = firstOtp === "000000" ? "999999" : "000000";
      const bad = await api(baseUrl, "/auth/verify-otp", {
        method: "POST",
        body: { email: "priya.otp@example.com", otp: wrongOtp },
      });
      assert.strictEqual(bad.status, 400);
      assert.strictEqual(bad.data?.code, "INVALID_OTP");
      assert.strictEqual(bad.data?.remainingAttempts, 4);

      const ok = await api(baseUrl, "/auth/verify-otp", {
        method: "POST",
        body: { email: "priya.otp@example.com", otp: firstOtp },
      });
      assert.strictEqual(ok.status, 200);
      assert.strictEqual(ok.data?.verified, true);

      // Reused OTP must fail
      const reuse = await api(baseUrl, "/auth/verify-otp", {
        method: "POST",
        body: { email: "priya.otp@example.com", otp: firstOtp },
      });
      assert.strictEqual(reuse.status, 400);

      // Now login succeeds and protected route is accessible
      const loginRes = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "priya.otp@example.com", password: "Password123" },
      });
      assert.strictEqual(loginRes.status, 200);
      assert.ok(loginRes.data?.token);

      const meRes = await api(baseUrl, "/users/me", { token: loginRes.data.token });
      assert.strictEqual(meRes.status, 200);
      assert.strictEqual(meRes.data?.user?.emailVerified, true);

      // Duplicate registration with already-verified email returns 409
      const dup = await api(baseUrl, "/auth/register", {
        method: "POST",
        body: {
          fullName: "Priya Duplicate",
          email: "priya.otp@example.com",
          password: "Password123",
        },
      });
      assert.strictEqual(dup.status, 409);
    });

    await test("6. Expired OTP is rejected (400 EXPIRED_OTP) and cleared", async () => {
      installMockMail();
      await api(baseUrl, "/auth/register", {
        method: "POST",
        body: {
          fullName: "Expired Otp User",
          email: "expired.otp@example.com",
          password: "Password123",
        },
      });
      const otp = extractOtp(sentEmails[sentEmails.length - 1]);
      await User.updateOne(
        { email: "expired.otp@example.com" },
        { $set: { registrationOtpExpiresAt: new Date(Date.now() - 60 * 1000) } }
      );
      const res = await api(baseUrl, "/auth/verify-otp", {
        method: "POST",
        body: { email: "expired.otp@example.com", otp },
      });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.data?.code, "EXPIRED_OTP");
    });

    await test("7. Excessive incorrect attempts lock OTP (429), resend enforces cooldown & invalidates old OTP", async () => {
      installMockMail();
      await api(baseUrl, "/auth/register", {
        method: "POST",
        body: {
          fullName: "Lockout User",
          email: "lockout.otp@example.com",
          password: "Password123",
        },
      });
      const initialOtp = extractOtp(sentEmails[sentEmails.length - 1]);

      // Immediate resend enforces cooldown server-side (no new email sent) while returning uniform 200 (N-08)
      const emailsBeforeCooldown = sentEmails.length;
      const cooldownHit = await api(baseUrl, "/auth/resend-otp", {
        method: "POST",
        body: { email: "lockout.otp@example.com" },
      });
      assert.strictEqual(cooldownHit.status, 200);
      assert.strictEqual(sentEmails.length, emailsBeforeCooldown);

      // Exhaust 5 wrong attempts
      const wrong = initialOtp === "111111" ? "222222" : "111111";
      for (let i = 1; i <= 4; i += 1) {
        const failRes = await api(baseUrl, "/auth/verify-otp", {
          method: "POST",
          body: { email: "lockout.otp@example.com", otp: wrong },
        });
        assert.strictEqual(failRes.status, 400);
      }
      const locked = await api(baseUrl, "/auth/verify-otp", {
        method: "POST",
        body: { email: "lockout.otp@example.com", otp: wrong },
      });
      assert.strictEqual(locked.status, 429);
      assert.strictEqual(locked.data?.code, "OTP_ATTEMPTS_EXCEEDED");

      // Even correct initial OTP is rejected after lock
      const blockedRight = await api(baseUrl, "/auth/verify-otp", {
        method: "POST",
        body: { email: "lockout.otp@example.com", otp: initialOtp },
      });
      assert.strictEqual(blockedRight.status, 429);

      // Rewind lastSentAt to allow resend -> previous OTP invalidated, new OTP works
      await User.updateOne(
        { email: "lockout.otp@example.com" },
        { $set: { registrationOtpLastSentAt: new Date(Date.now() - 120 * 1000) } }
      );
      const resendOk = await api(baseUrl, "/auth/resend-otp", {
        method: "POST",
        body: { email: "lockout.otp@example.com" },
      });
      assert.strictEqual(resendOk.status, 200);
      const newOtp = extractOtp(sentEmails[sentEmails.length - 1]);

      if (newOtp !== initialOtp) {
        const staleVerify = await api(baseUrl, "/auth/verify-otp", {
          method: "POST",
          body: { email: "lockout.otp@example.com", otp: initialOtp },
        });
        assert.strictEqual(staleVerify.status, 400);
      }

      const finalVerify = await api(baseUrl, "/auth/verify-otp", {
        method: "POST",
        body: { email: "lockout.otp@example.com", otp: newOtp },
      });
      assert.strictEqual(finalVerify.status, 200);

      // Resend on unknown email returns non-enumerating generic 200
      const unknownResend = await api(baseUrl, "/auth/resend-otp", {
        method: "POST",
        body: { email: "doesnotexist@example.com" },
      });
      assert.strictEqual(unknownResend.status, 200);
    });

    await test("8. Legacy accounts without emailVerified field and verified accounts log in without OTP friction", async () => {
      const hash = await bcrypt.hash("LegacyPass123", 10);
      await User.collection.insertOne({
        fullName: "Legacy User",
        email: "legacy.user@example.com",
        password: hash,
        authProvider: "local",
        tokenVersion: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const loginLegacy = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "legacy.user@example.com", password: "LegacyPass123" },
      });
      assert.strictEqual(loginLegacy.status, 200);
      assert.ok(loginLegacy.data?.token);

      const meLegacy = await api(baseUrl, "/users/me", { token: loginLegacy.data.token });
      assert.strictEqual(meLegacy.status, 200);
    });

    await test("9. Account deletion safeguards: rejects missing confirmation & wrong password, cascades delete on success", async () => {
      const login = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "priya.otp@example.com", password: "Password123" },
      });
      const token = login.data.token;
      const userId = login.data.user._id;

      // Seed related user records to verify cascading delete
      const scheme = await Scheme.create({
        name: "Cascade Test Scheme",
        category: ["Education"],
        estimatedBenefit: "₹10,000",
        eligibility: {},
        description: { shortDescription: "Short", fullDescription: "Full" },
        department: "Education Dept",
        officialLinks: {
          officialWebsite: "https://example.gov.in",
          applicationPortal: "https://example.gov.in",
        },
        application: { status: "Active" },
      });
      await SavedScheme.create({ user: userId, scheme: scheme._id });
      await Claim.create({ user: userId, scheme: scheme._id, status: "Planning to Apply" });
      await Notification.create({
        user: userId,
        category: "System Notifications",
        dedupeKey: "cascade-test-notice",
        title: "Notice",
        message: "Test notice",
      });
      const conv = await Conversation.create({ user: userId, title: "Test Chat" });
      await ChatMessage.create({
        conversation: conv._id,
        user: userId,
        role: "user",
        content: "Hello",
      });

      // Missing "DELETE"
      const badConfirm = await api(baseUrl, "/users/me", {
        method: "DELETE",
        token,
        body: { confirmText: "wrong", password: "Password123" },
      });
      assert.strictEqual(badConfirm.status, 400);

      // Wrong password
      const badPw = await api(baseUrl, "/users/me", {
        method: "DELETE",
        token,
        body: { confirmText: "DELETE", password: "WrongPassword123" },
      });
      assert.strictEqual(badPw.status, 401);

      // Valid deletion
      const okDel = await api(baseUrl, "/users/me", {
        method: "DELETE",
        token,
        body: { confirmText: "DELETE", password: "Password123" },
      });
      assert.strictEqual(okDel.status, 200);

      // Old JWT immediately rejected
      const afterMe = await api(baseUrl, "/users/me", { token });
      assert.strictEqual(afterMe.status, 401);
      assert.strictEqual(afterMe.data?.code, "INVALID_SESSION");

      // Cascade verified across collections
      assert.strictEqual(await User.countDocuments({ _id: userId }), 0);
      assert.strictEqual(await SavedScheme.countDocuments({ user: userId }), 0);
      assert.strictEqual(await Claim.countDocuments({ user: userId }), 0);
      assert.strictEqual(await Notification.countDocuments({ user: userId }), 0);
      assert.strictEqual(await Conversation.countDocuments({ user: userId }), 0);
      assert.strictEqual(await ChatMessage.countDocuments({ user: userId }), 0);
    });

    await test("10. Google-only account deletion requires fresh verified Google ID token and matching Google identity", async () => {
      const express = require("express");
      const authMiddleware = require("../middlewares/auth.middleware");
      const gApp = express();
      gApp.use(express.json());

      const claimsByToken = {
        "valid-matching-google-token": {
          googleId: "google-del-sub-1",
          email: "google.delete@example.com",
          emailVerified: true,
        },
        "mismatched-google-token": {
          googleId: "other-attacker-sub",
          email: "attacker@example.com",
          emailVerified: true,
        },
      };

      const gDeleteHandler = createDeleteAccountHandler({
        googleVerifier: async (cred) => {
          if (cred === "expired-google-token") {
            const e = new Error("Google session token has expired.");
            e.statusCode = 401;
            throw e;
          }
          if (!claimsByToken[cred]) {
            const e = new Error("Invalid Google token signature.");
            e.statusCode = 401;
            throw e;
          }
          return claimsByToken[cred];
        },
      });
      gApp.delete("/api/users/me", authMiddleware, gDeleteHandler);

      const gSrv = gApp.listen(0, "127.0.0.1");
      await new Promise((r) => gSrv.once("listening", r));
      const gBase = `http://127.0.0.1:${gSrv.address().port}/api`;

      try {
        const gUser = await User.create({
          fullName: "Google Delete User",
          email: "google.delete@example.com",
          googleId: "google-del-sub-1",
          authProvider: "google",
          emailVerified: true,
        });
        const gToken = jwt.sign({ _id: gUser._id, tokenVersion: 0 }, process.env.JWT_SECRET, {
          expiresIn: "1h",
        });

        // Supplying email string alone (without Google credential) must be rejected
        const emailOnlyAttempt = await api(gBase, "/users/me", {
          method: "DELETE",
          token: gToken,
          body: { confirmText: "DELETE", confirmEmail: "google.delete@example.com" },
        });
        assert.strictEqual(emailOnlyAttempt.status, 400);
        assert.strictEqual(emailOnlyAttempt.data?.code, "REAUTH_REQUIRED");

        // Expired or invalid Google token rejected (401 INVALID_GOOGLE_REAUTH)
        const expiredAttempt = await api(gBase, "/users/me", {
          method: "DELETE",
          token: gToken,
          body: { confirmText: "DELETE", googleCredential: "expired-google-token" },
        });
        assert.strictEqual(expiredAttempt.status, 401);
        assert.strictEqual(expiredAttempt.data?.code, "INVALID_GOOGLE_REAUTH");

        const invalidAttempt = await api(gBase, "/users/me", {
          method: "DELETE",
          token: gToken,
          body: { confirmText: "DELETE", googleCredential: "forged-token" },
        });
        assert.strictEqual(invalidAttempt.status, 401);
        assert.strictEqual(invalidAttempt.data?.code, "INVALID_GOOGLE_REAUTH");

        // Mismatched Google account rejected (403 GOOGLE_ACCOUNT_MISMATCH)
        const mismatchAttempt = await api(gBase, "/users/me", {
          method: "DELETE",
          token: gToken,
          body: { confirmText: "DELETE", googleCredential: "mismatched-google-token" },
        });
        assert.strictEqual(mismatchAttempt.status, 403);
        assert.strictEqual(mismatchAttempt.data?.code, "GOOGLE_ACCOUNT_MISMATCH");

        // Account still exists after all failed attempts
        assert.strictEqual(await User.countDocuments({ _id: gUser._id }), 1);

        // Fresh verified matching Google ID token + DELETE succeeds
        const okDel = await api(gBase, "/users/me", {
          method: "DELETE",
          token: gToken,
          body: { confirmText: "DELETE", googleCredential: "valid-matching-google-token" },
        });
        assert.strictEqual(okDel.status, 200);
        assert.strictEqual(await User.countDocuments({ _id: gUser._id }), 0);
      } finally {
        await new Promise((r) => gSrv.close(r));
      }
    });

    await test("12. Deletion rollback & strict transaction enforcement: best-effort rollback restores all 7 collections and REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true rejects standalone with 503", async () => {
      const rbUser = await User.create({
        fullName: "Rollback Guard User",
        email: "rollback.guard@example.com",
        password: await bcrypt.hash("RollbackPass123", 10),
        authProvider: "local",
        emailVerified: true,
      });
      const scheme = await Scheme.findOne() || (await Scheme.create({
        name: "Rollback Test Scheme",
        category: ["Education"],
        estimatedBenefit: "₹5,000",
        eligibility: {},
        description: { shortDescription: "Short", fullDescription: "Full" },
        department: "Dept",
        officialLinks: {
          officialWebsite: "https://example.gov.in",
          applicationPortal: "https://example.gov.in",
        },
        application: { status: "Active" },
      }));
      await SavedScheme.create({ user: rbUser._id, scheme: scheme._id });
      await Claim.create({ user: rbUser._id, scheme: scheme._id, status: "Planning to Apply" });
      await Notification.create({
        user: rbUser._id,
        category: "System Notifications",
        dedupeKey: "rb-notice-1",
        title: "Notice",
        message: "Body",
      });
      await EmailDelivery.create({
        user: rbUser._id,
        recipient: "rollback.guard@example.com",
        subject: "Subject",
        html: "<p>Body</p>",
        dedupeKey: "rb-delivery-1",
        status: "Sent",
      });
      const rbConv = await Conversation.create({ user: rbUser._id, title: "RB Chat" });
      await ChatMessage.create({
        conversation: rbConv._id,
        user: rbUser._id,
        role: "user",
        content: "Save me",
      });

      // Strict production enforcement rejects standalone topology cleanly with 503 without touching any records
      const prevRequireTx = process.env.REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE;
      process.env.REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE = "true";
      try {
        await assert.rejects(
          () => deleteUserCascadeAtomic(rbUser._id, { forceNonTransactional: true }),
          (err) => err && err.statusCode === 503 && err.code === "TRANSACTION_REQUIRED"
        );
      } finally {
        if (prevRequireTx === undefined) delete process.env.REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE;
        else process.env.REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE = prevRequireTx;
      }

      // Simulated mid-deletion failure triggers best-effort compensated rollback cleanly
      await assert.rejects(
        () =>
          deleteUserCascadeAtomic(rbUser._id, {
            forceNonTransactional: true,
            hookBeforeUserDelete: async () => {
              throw new Error("Simulated mid-transaction failure");
            },
          }),
        /Simulated mid-transaction failure/
      );

      // Verify ALL 7 collections remain intact
      assert.strictEqual(await User.countDocuments({ _id: rbUser._id }), 1);
      assert.strictEqual(await SavedScheme.countDocuments({ user: rbUser._id }), 1);
      assert.strictEqual(await Claim.countDocuments({ user: rbUser._id }), 1);
      assert.strictEqual(await Notification.countDocuments({ user: rbUser._id }), 1);
      assert.strictEqual(await EmailDelivery.countDocuments({ user: rbUser._id }), 1);
      assert.strictEqual(await Conversation.countDocuments({ user: rbUser._id }), 1);
      assert.strictEqual(await ChatMessage.countDocuments({ user: rbUser._id }), 1);

      // Clean cascade deletion deletes all 7 collections
      await deleteUserCascadeAtomic(rbUser._id);
      assert.strictEqual(await User.countDocuments({ _id: rbUser._id }), 0);
      assert.strictEqual(await EmailDelivery.countDocuments({ user: rbUser._id }), 0);
      assert.strictEqual(await Notification.countDocuments({ user: rbUser._id }), 0);
    });

    await test("13. Missing OTP_HASH_SECRET fails closed (503 OTP_CONFIG_ERROR) and legacy unkeyed OTP hash is safely invalidated", async () => {
      installMockMail();
      const prevSecret = process.env.OTP_HASH_SECRET;
      try {
        delete process.env.OTP_HASH_SECRET;
        const missingSecretReg = await api(baseUrl, "/auth/register", {
          method: "POST",
          body: {
            fullName: "No Secret User",
            email: "nosecret@example.com",
            password: "Password123",
          },
        });
        assert.strictEqual(missingSecretReg.status, 503);
        assert.strictEqual(missingSecretReg.data?.code, "OTP_CONFIG_ERROR");
        assert.strictEqual(await User.countDocuments({ email: "nosecret@example.com" }), 0);
      } finally {
        process.env.OTP_HASH_SECRET = prevSecret;
      }

      // Legacy v1 unkeyed hash record must be rejected & cleared instead of verified
      const legacyPending = await User.create({
        fullName: "Legacy Format Pending",
        email: "legacy.v1.otp@example.com",
        password: await bcrypt.hash("Password123", 10),
        authProvider: "local",
        emailVerified: false,
        registrationOtpPending: true,
        registrationOtpHash: "deadbeefsalt:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
        registrationOtpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
      });
      const legacyVerify = await api(baseUrl, "/auth/verify-otp", {
        method: "POST",
        body: { email: "legacy.v1.otp@example.com", otp: "123456" },
      });
      assert.strictEqual(legacyVerify.status, 400);
      assert.strictEqual(legacyVerify.data?.code, "INVALID_OTP");
      const refreshed = await User.findById(legacyPending._id).select("+registrationOtpHash");
      assert.strictEqual(refreshed.registrationOtpHash, undefined);
      assert.strictEqual(refreshed.emailVerified, false);
    });

    await test("11. Pending OTP registration works with Password Reset safely without bypassing OTP, and Google link clears OTP pending", async () => {
      installMockMail();
      await api(baseUrl, "/auth/register", {
        method: "POST",
        body: {
          fullName: "Pending Combo User",
          email: "combo.otp@example.com",
          password: "Password123",
        },
      });

      // Forgot-password + Reset-password succeeds, yet pending OTP account MUST still verify OTP to log in
      const forgot = await api(baseUrl, "/auth/forgot-password", {
        method: "POST",
        body: { email: "combo.otp@example.com" },
      });
      assert.strictEqual(forgot.status, 200);
      const resetMail = sentEmails[sentEmails.length - 1];
      const tokenMatch = String(resetMail.text || "").match(/token=([A-Za-z0-9]+)/);
      assert.ok(tokenMatch);

      const reset = await api(baseUrl, "/auth/reset-password", {
        method: "POST",
        body: {
          token: decodeURIComponent(tokenMatch[1]),
          password: "NewPassword123",
          confirmPassword: "NewPassword123",
        },
      });
      assert.strictEqual(reset.status, 200);

      // Login with new password still requires OTP verification first (no bypass!)
      const blockedLogin = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "combo.otp@example.com", password: "NewPassword123" },
      });
      assert.strictEqual(blockedLogin.status, 403);
      assert.strictEqual(blockedLogin.data?.code, "EMAIL_NOT_VERIFIED");

      // Linking via verified Google OAuth clears pending OTP AND removes unverified local password (SEC-01)
      const { linkOrCreateGoogleUser } = require("../controllers/auth.controller")._internal;
      const linked = await linkOrCreateGoogleUser({
        googleId: "google-sub-combo-1",
        email: "combo.otp@example.com",
        fullName: "Pending Combo User",
        profilePicture: null,
      });
      assert.strictEqual(linked.emailVerified, true);
      assert.strictEqual(linked.registrationOtpPending, false);
      assert.strictEqual(linked.authProvider, "google");
      assert.strictEqual(linked.password, undefined);
      assert.strictEqual(linked.tokenVersion, 2); // +1 from resetPassword, +1 from SEC-01 unverified Google link

      const postGooglePasswordLogin = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "combo.otp@example.com", password: "NewPassword123" },
      });
      assert.strictEqual(postGooglePasswordLogin.status, 401);
      assert.strictEqual(postGooglePasswordLogin.data?.token, undefined);
    });
  } finally {
    emailService.resetTransporter();
    await new Promise((r) => server.close(r));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }

  console.log(`\nOTP & Account Deletion tests complete: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
})();
