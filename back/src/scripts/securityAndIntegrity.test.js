/**
 * securityAndIntegrity.test.js
 *
 * Group A verification tests covering:
 * - Security headers & hidden X-Powered-By
 * - Malformed JSON clean 400 JSON response (no stack trace HTML)
 * - Registration email/name/password strength validation (400)
 * - Login NoSQL operator injection prevention (400) & uniform 401 anti-enumeration
 * - Profile optional eligibility attributes save + disability uncheck cleanup (NEW-001) + duplicate email 409
 * - Scheme search regex escaping (GET /api/schemes?search=[) & ObjectId 400 guards
 * - SavedScheme ObjectId 400 guards
 * - Fail-closed admin closed-scheme JWT session check (NEW-003)
 * - Genuine Contact endpoint (/api/contact) validation, 503 unconfigured, and Nodemailer delivery
 *
 * Run: node src/scripts/securityAndIntegrity.test.js (from back/)
 */

const assert = require("assert");
const http = require("http");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET = process.env.JWT_SECRET || "claimit_group_a_secret";
process.env.OTP_HASH_SECRET =
  process.env.OTP_HASH_SECRET || "claimit_test_otp_hmac_secret_32_bytes_ok";
process.env.CLIENT_URL = process.env.CLIENT_URL || "https://claimit.example";
process.env.ADMIN_EMAILS = "admin.qa@claimit.in";

const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_group_a_security"
);

const app = require("../app");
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

function reqRaw(port, route, { method = "GET", bodyStr, headers = {}, token } = {}) {
  return new Promise((resolve, reject) => {
    const h = { ...headers };
    if (bodyStr !== undefined && !h["Content-Type"]) {
      h["Content-Type"] = "application/json";
    }
    if (token) h.Authorization = `Bearer ${token}`;
    if (bodyStr !== undefined) h["Content-Length"] = Buffer.byteLength(bodyStr);

    const req = http.request(
      { hostname: "127.0.0.1", port, path: route, method, headers: h },
      (res) => {
        let raw = "";
        res.on("data", (c) => (raw += c));
        res.on("end", () => {
          let json = null;
          try { json = JSON.parse(raw); } catch { /* non-JSON */ }
          resolve({ status: res.statusCode, headers: res.headers, raw, json });
        });
      }
    );
    req.on("error", reject);
    if (bodyStr !== undefined) req.write(bodyStr);
    req.end();
  });
}

async function run() {
  console.log("\n--- Group A Security, Validation & Data Integrity Tests ---");

  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const { port } = server.address();

  const sentContacts = [];
  const capturedOtps = new Map();

  function enableCaptureTransporter() {
    emailService.setTransporterForTesting({
      async sendMail(opts) {
        const match = String(opts.text || "").match(/\b(\d{6})\b/);
        if (match) {
          capturedOtps.set(String(opts.to || "").toLowerCase(), match[1]);
        }
        return { messageId: "otp-capture", accepted: [opts.to] };
      },
    });
  }

  async function registerAndVerify(fullName, email, password) {
    enableCaptureTransporter();
    const reg = await reqRaw(port, "/api/auth/register", {
      method: "POST",
      bodyStr: JSON.stringify({ fullName, email, password }),
    });
    assert.equal(reg.status, 201);
    const otp = capturedOtps.get(email.toLowerCase());
    assert.ok(otp, `Expected OTP captured for ${email}`);
    const verify = await reqRaw(port, "/api/auth/verify-otp", {
      method: "POST",
      bodyStr: JSON.stringify({ email, otp }),
    });
    assert.equal(verify.status, 200);
  }

  try {
    await test("1. Security headers present and X-Powered-By disabled", async () => {
      const res = await reqRaw(port, "/api/health");
      assert.equal(res.status, 200);
      assert.equal(res.headers["x-powered-by"], undefined);
      assert.equal(res.headers["x-content-type-options"], "nosniff");
      assert.equal(res.headers["x-frame-options"], "DENY");
      assert.ok(res.headers["referrer-policy"]);
    });

    await test("2. Malformed JSON body returns clean 400 JSON without HTML stack trace", async () => {
      const res = await reqRaw(port, "/api/auth/login", {
        method: "POST",
        bodyStr: "{bad json",
      });
      assert.equal(res.status, 400);
      assert.equal(res.json?.code, "INVALID_JSON");
      assert.ok(!res.raw.includes("<!DOCTYPE html>"));
    });

    await test("3. /auth/register rejects empty name, invalid email, and weak password with 400", async () => {
      const badEmail = await reqRaw(port, "/api/auth/register", {
        method: "POST",
        bodyStr: JSON.stringify({ fullName: "Valid Name", email: "bad-email", password: "Password123" }),
      });
      assert.equal(badEmail.status, 400);

      const weakPw = await reqRaw(port, "/api/auth/register", {
        method: "POST",
        bodyStr: JSON.stringify({ fullName: "Valid Name", email: "ok@example.com", password: "1" }),
      });
      assert.equal(weakPw.status, 400);

      const emptyName = await reqRaw(port, "/api/auth/register", {
        method: "POST",
        bodyStr: JSON.stringify({ fullName: "   ", email: "ok@example.com", password: "Password123" }),
      });
      assert.equal(emptyName.status, 400);
    });

    await test("4. /auth/login rejects NoSQL operator objects ($ne) with 400 & returns uniform 401 anti-enumeration", async () => {
      await registerAndVerify("User One", "user1@example.com", "Password123");

      const nosql = await reqRaw(port, "/api/auth/login", {
        method: "POST",
        bodyStr: JSON.stringify({ email: { $ne: "" }, password: { $ne: "" } }),
      });
      assert.equal(nosql.status, 400);

      const unknown = await reqRaw(port, "/api/auth/login", {
        method: "POST",
        bodyStr: JSON.stringify({ email: "nobody@example.com", password: "Password123" }),
      });
      const wrongPw = await reqRaw(port, "/api/auth/login", {
        method: "POST",
        bodyStr: JSON.stringify({ email: "user1@example.com", password: "WrongPassword123" }),
      });
      assert.equal(unknown.status, 401);
      assert.equal(wrongPw.status, 401);
      assert.equal(unknown.json?.message, wrongPw.json?.message);
    });

    await test("5. Profile saves all 5 optional eligibility attributes, clears disabilityPercentage when unchecked, and handles duplicate email with 409", async () => {
      await registerAndVerify("User Two", "user2@example.com", "Password123");
      const login1 = await reqRaw(port, "/api/auth/login", {
        method: "POST",
        bodyStr: JSON.stringify({ email: "user1@example.com", password: "Password123" }),
      });
      const token1 = login1.json.token;

      const put1 = await reqRaw(port, "/api/users/me", {
        method: "PUT",
        token: token1,
        bodyStr: JSON.stringify({
          residenceType: "Rural",
          isBpl: true,
          isMinority: true,
          hasDisability: true,
          disabilityPercentage: 60,
        }),
      });
      assert.equal(put1.status, 200);
      assert.equal(put1.json.user.residenceType, "Rural");
      assert.equal(put1.json.user.isBpl, true);
      assert.equal(put1.json.user.isMinority, true);
      assert.equal(put1.json.user.hasDisability, true);
      assert.equal(put1.json.user.disabilityPercentage, 60);

      // Verify persisted on fresh GET
      const get1 = await reqRaw(port, "/api/users/me", { token: token1 });
      assert.equal(get1.status, 200);
      assert.equal(get1.json.user.isBpl, true);
      assert.equal(get1.json.user.disabilityPercentage, 60);

      // Uncheck disability and pass null percentage -> clears disabilityPercentage cleanly
      const putUncheck = await reqRaw(port, "/api/users/me", {
        method: "PUT",
        token: token1,
        bodyStr: JSON.stringify({
          hasDisability: false,
          disabilityPercentage: null,
          residenceType: "",
        }),
      });
      assert.equal(putUncheck.status, 200);
      assert.equal(putUncheck.json.user.hasDisability, false);
      assert.equal(putUncheck.json.user.disabilityPercentage, undefined);
      assert.equal(putUncheck.json.user.residenceType, undefined);

      // Duplicate email returns 409 without exposing MongoDB error strings
      const dup = await reqRaw(port, "/api/users/me", {
        method: "PUT",
        token: token1,
        bodyStr: JSON.stringify({ email: "user2@example.com", currentPassword: "Password123" }),
      });
      assert.equal(dup.status, 409);
      assert.ok(!JSON.stringify(dup.json).includes("E11000"));
    });

    await test("6. Scheme search escapes regex metacharacters ([) and invalid ObjectIds return 400 (never 500)", async () => {
      const searchBracket = await reqRaw(port, "/api/schemes?search=%5B");
      assert.equal(searchBracket.status, 200);

      const badSchemeId = await reqRaw(port, "/api/schemes/not-an-id");
      assert.equal(badSchemeId.status, 400);

      const login1 = await reqRaw(port, "/api/auth/login", {
        method: "POST",
        bodyStr: JSON.stringify({ email: "user1@example.com", password: "Password123" }),
      });
      const t1 = login1.json.token;

      const badSave = await reqRaw(port, "/api/saved-schemes", {
        method: "POST",
        token: t1,
        bodyStr: JSON.stringify({ schemeId: "not-an-id" }),
      });
      assert.equal(badSave.status, 400);

      const badDelSave = await reqRaw(port, "/api/saved-schemes/not-an-id", {
        method: "DELETE",
        token: t1,
      });
      assert.equal(badDelSave.status, 400);
    });

    await test("7. Admin closed-scheme endpoint enforces fail-closed tokenVersion validation", async () => {
      const admin = await User.create({
        fullName: "Admin QA",
        email: "admin.qa@claimit.in",
        password: await bcrypt.hash("AdminPass123", 10),
        authProvider: "local",
        emailVerified: true,
        registrationOtpPending: false,
        tokenVersion: 1,
      });

      const staleAdminToken = jwt.sign(
        { _id: admin._id, tokenVersion: 0 },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
      );
      const staleRes = await reqRaw(port, "/api/schemes?includeClosed=true", {
        token: staleAdminToken,
      });
      assert.equal(staleRes.status, 401);

      const validAdminToken = jwt.sign(
        { _id: admin._id, tokenVersion: 1 },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
      );
      const okRes = await reqRaw(port, "/api/schemes?includeClosed=true", {
        token: validAdminToken,
      });
      assert.equal(okRes.status, 200);
    });

    await test("8. /api/contact validates fields, returns 503 if SMTP unconfigured, and delivers via Nodemailer when configured", async () => {
      emailService.resetTransporter();
      emailService.resetTransporter();
      const badContact = await reqRaw(port, "/api/contact", {
        method: "POST",
        bodyStr: JSON.stringify({ name: "", email: "bad", message: "hi" }),
      });
      assert.equal(badContact.status, 400);

      const unconfigured = await reqRaw(port, "/api/contact", {
        method: "POST",
        bodyStr: JSON.stringify({
          name: "QA Citizen",
          email: "citizen@example.com",
          topic: "Bug report",
          message: "This is a genuine detailed message for ClaimIt support.",
        }),
      });
      assert.equal(unconfigured.status, 503);
      assert.equal(unconfigured.json?.code, "EMAIL_NOT_CONFIGURED");

      emailService.setTransporterForTesting({
        async sendMail(opts) {
          sentContacts.push(opts);
          return { messageId: "contact-ok", accepted: [opts.to] };
        },
      });
      const prevContactTo = process.env.CONTACT_TO_EMAIL;
      process.env.CONTACT_TO_EMAIL = "support@claimit.example";

      try {
        const okContact = await reqRaw(port, "/api/contact", {
          method: "POST",
          bodyStr: JSON.stringify({
            name: "QA Citizen",
            email: "citizen@example.com",
            topic: "Bug report",
            message: "This is a genuine detailed message for ClaimIt support.",
          }),
        });
        assert.equal(okContact.status, 200);
        assert.equal(sentContacts.length, 1);
        assert.equal(sentContacts[0].to, "support@claimit.example");
        assert.equal(sentContacts[0].replyTo, "citizen@example.com");
      } finally {
        if (prevContactTo === undefined) delete process.env.CONTACT_TO_EMAIL;
        else process.env.CONTACT_TO_EMAIL = prevContactTo;
      }
    });
  } finally {
    emailService.resetTransporter();
    await new Promise((r) => server.close(r));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }

  console.log(`\nGroup A Security/Integrity tests complete: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run();
