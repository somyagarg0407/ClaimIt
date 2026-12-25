/**
 * authRateLimit.test.js
 *
 * Comprehensive automated tests for SEC-02: Authentication Rate Limiting
 * Covers:
 * - Normal login within limit + per-(ip, email) brute-force blocking (429)
 * - IP-wide login credential-spraying ceiling (429) without breaking unrelated endpoints
 * - Google Login (/auth/google/login + /auth/google mode:'login') rate limiting (20/15m)
 * - Google Registration (/auth/google/register + /auth/google mode:'register') rate limiting (10/15m)
 * - Normal registration (/auth/register, 15/15m)
 * - OTP verification (/auth/verify-otp, 10 per email+ip / 15 per ip)
 * - OTP resend (/auth/resend-otp, 5/15m)
 * - Forgot password (/auth/forgot-password, 5/15m)
 * - Reset password (/auth/reset-password, 10/15m) & Email verify / resend-verification limits
 * - Isolated per-endpoint limits, window expiry recovery, and non-numeric fallback safety
 *
 * Run: node src/scripts/authRateLimit.test.js (from back/)
 */

const assert = require("assert");
const http = require("http");
const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { OAuth2Client } = require("google-auth-library");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET = process.env.JWT_SECRET || "claimit_sec02_test_jwt_secret";
process.env.OTP_HASH_SECRET =
  process.env.OTP_HASH_SECRET || "claimit_sec02_otp_hmac_secret_32_bytes_ok";

const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_sec02_ratelimit"
);

const app = require("../app");
const authRoutes = require("../routes/auth.routes");
const userRoutes = require("../routes/user.routes");
const User = require("../models/User.model");
const emailService = require("../services/email.service");
const { createRateLimiter, parsePositiveInt } = require("../middlewares/rateLimit.middleware");

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓  ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  ✗  ${name}`);
    console.error(`       ${err.stack || err.message}`);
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

function resetAllAuthLimiters() {
  authRoutes._rateLimitersForTesting.resetAll();
  userRoutes._rateLimitersForTesting.resetAll();
}

async function run() {
  console.log("\n--- UNIT TESTS: Rate Limiter Middleware & Window Reset ---");

  await test("U1: parsePositiveInt accepts only finite positive integers and rejects fractional/invalid inputs", () => {
    // Valid inputs
    assert.strictEqual(parsePositiveInt(1, 15), 1);
    assert.strictEqual(parsePositiveInt(100, 15), 100);
    assert.strictEqual(parsePositiveInt("5000", 15), 5000);
    assert.strictEqual(parsePositiveInt("20", 15), 20);

    // Invalid inputs (zero, negative, fractional, non-finite, empty/non-numeric)
    assert.strictEqual(parsePositiveInt(0, 15), 15);
    assert.strictEqual(parsePositiveInt("0", 15), 15);
    assert.strictEqual(parsePositiveInt(-1, 15), 15);
    assert.strictEqual(parsePositiveInt("-5", 15), 15);
    assert.strictEqual(parsePositiveInt(0.5, 15), 15);
    assert.strictEqual(parsePositiveInt(1.5, 15), 15);
    assert.strictEqual(parsePositiveInt("0.5", 15), 15);
    assert.strictEqual(parsePositiveInt("1.5", 15), 15);
    assert.strictEqual(parsePositiveInt(NaN, 15), 15);
    assert.strictEqual(parsePositiveInt(Infinity, 15), 15);
    assert.strictEqual(parsePositiveInt(-Infinity, 15), 15);
    assert.strictEqual(parsePositiveInt("", 15), 15);
    assert.strictEqual(parsePositiveInt("   ", 15), 15);
    assert.strictEqual(parsePositiveInt("abc", 15), 15);
    assert.strictEqual(parsePositiveInt(null, 15), 15);
    assert.strictEqual(parsePositiveInt(undefined, 15), 15);
    assert.strictEqual(parsePositiveInt(true, 15), 15);

    // Fractional values for createRateLimiter config options fall back to safe defaults
    const fallbackLimiter = createRateLimiter({
      windowMs: 0.5,
      maxRequests: 1.5,
      maxEntries: 0.5,
      cleanupBatchSize: 1.5,
    });
    assert.deepStrictEqual(fallbackLimiter._getConfig(), {
      windowMs: 60 * 1000,
      maxRequests: 12,
      maxEntries: 5000,
      cleanupBatchSize: 32,
    });
  });

  await test("U2: Rate limiter enforces limit, sets standard headers, returns 429, and resets cleanly after window expires", async () => {
    const miniApp = express();
    const shortLimiter = createRateLimiter({
      windowMs: 80,
      maxRequests: 2,
      message: "Short window exhausted.",
    });
    miniApp.post("/probe", shortLimiter, (_req, res) => {
      res.status(200).json({ success: true });
    });

    const srv = http.createServer(miniApp);
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${srv.address().port}`;

    try {
      const r1 = await api(url, "/probe", { method: "POST" });
      assert.strictEqual(r1.status, 200);
      assert.strictEqual(r1.headers.get("x-ratelimit-limit"), "2");
      assert.strictEqual(r1.headers.get("x-ratelimit-remaining"), "1");

      const r2 = await api(url, "/probe", { method: "POST" });
      assert.strictEqual(r2.status, 200);
      assert.strictEqual(r2.headers.get("x-ratelimit-remaining"), "0");

      const r3 = await api(url, "/probe", { method: "POST" });
      assert.strictEqual(r3.status, 429);
      assert.strictEqual(r3.data.success, false);
      assert.strictEqual(r3.data.code, "RATE_LIMITED");
      assert.strictEqual(r3.data.message, "Short window exhausted.");
      assert.ok(Number(r3.headers.get("retry-after")) >= 1);

      // Wait for window expiry and verify recovery
      await new Promise((r) => setTimeout(r, 110));
      const r4 = await api(url, "/probe", { method: "POST" });
      assert.strictEqual(r4.status, 200);
    } finally {
      await new Promise((r) => srv.close(r));
    }
  });

  await test("U3 & U4: Expired entries (< 500 total) are reliably cleaned while active buckets stay intact", async () => {
    const miniApp = express();
    miniApp.use(express.json());
    const emailLimiter = createRateLimiter({
      windowMs: 90,
      maxRequests: 2,
      cleanupBatchSize: 32,
      keyGenerator: (req) => `email:${req.body?.email || "none"}`,
    });
    miniApp.post("/probe-email", emailLimiter, (_req, res) => {
      res.status(200).json({ success: true });
    });

    const srv = http.createServer(miniApp);
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${srv.address().port}`;

    try {
      // Seed 20 unique expired buckets (well below 500)
      for (let i = 0; i < 20; i += 1) {
        await api(url, "/probe-email", {
          method: "POST",
          body: { email: `stale${i}@example.com` },
        });
      }
      assert.strictEqual(emailLimiter._getStatsForTesting().size, 20);

      // Wait ~55ms, add an active key, then wait another ~50ms so stale0..19 expire while activeKey is still active
      await new Promise((r) => setTimeout(r, 55));
      await api(url, "/probe-email", {
        method: "POST",
        body: { email: "still.active@example.com" },
      });
      await new Promise((r) => setTimeout(r, 50));

      // Send one request for still.active@example.com -> stale buckets cleaned, active bucket preserved & hits 2nd request
      const activeSecond = await api(url, "/probe-email", {
        method: "POST",
        body: { email: "still.active@example.com" },
      });
      assert.strictEqual(activeSecond.status, 200);
      assert.strictEqual(activeSecond.headers.get("x-ratelimit-remaining"), "0");

      const statsAfterCleanup = emailLimiter._getStatsForTesting();
      assert.strictEqual(statsAfterCleanup.size, 1);
      assert.deepStrictEqual(statsAfterCleanup.keys, ["email:still.active@example.com"]);

      // 3rd request for active bucket MUST still be rate-limited (never accidentally deleted!)
      const activeThird = await api(url, "/probe-email", {
        method: "POST",
        body: { email: "still.active@example.com" },
      });
      assert.strictEqual(activeThird.status, 429);
    } finally {
      await new Promise((r) => srv.close(r));
    }
  });

  await test("U5: Many unique email addresses cannot cause unbounded Map growth or evict active buckets", async () => {
    const miniApp = express();
    miniApp.use(express.json());
    const boundedLimiter = createRateLimiter({
      windowMs: 5000,
      maxRequests: 2,
      maxEntries: 5,
      keyGenerator: (req) => `email:${req.body?.email || "none"}`,
    });
    miniApp.post("/bounded", boundedLimiter, (_req, res) => {
      res.status(200).json({ success: true });
    });

    const srv = http.createServer(miniApp);
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${srv.address().port}`;

    try {
      // Establish an active bucket at its limit (2 hits)
      assert.strictEqual(
        (await api(url, "/bounded", { method: "POST", body: { email: "victim@example.com" } })).status,
        200
      );
      assert.strictEqual(
        (await api(url, "/bounded", { method: "POST", body: { email: "victim@example.com" } })).status,
        200
      );

      // Flood 40 distinct email addresses within the active window
      for (let i = 0; i < 40; i += 1) {
        await api(url, "/bounded", {
          method: "POST",
          body: { email: `unique_flood_${i}@example.com` },
        });
      }

      const stats = boundedLimiter._getStatsForTesting();
      assert.ok(
        stats.size <= 5,
        `Expected bounded Map size <= 5, got ${stats.size}`
      );
      assert.ok(
        stats.keys.includes("email:victim@example.com"),
        "Active victim bucket must remain intact during flood"
      );

      // Victim bucket is STILL throttled (429) — flood did not reset its counter
      const victimCheck = await api(url, "/bounded", {
        method: "POST",
        body: { email: "victim@example.com" },
      });
      assert.strictEqual(victimCheck.status, 429);
    } finally {
      await new Promise((r) => srv.close(r));
    }
  });

  console.log("\n--- INTEGRATION TESTS: SEC-02 Auth Route Rate Limiting ---");

  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  emailService.setTransporterForTesting({
    async sendMail(opts) {
      return { messageId: "sec02-mock", accepted: [opts.to] };
    },
  });

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  try {
    const seededUser = await User.create({
      fullName: "Rate Limit Test User",
      email: "ratelimit.user@example.com",
      password: await bcrypt.hash("CorrectPass123", 10),
      authProvider: "local",
      emailVerified: true,
      registrationOtpPending: false,
      tokenVersion: 0,
    });
    const seededJwt = jwt.sign(
      { _id: seededUser._id, tokenVersion: 0 },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    await test("1 & 2. Normal login works cleanly; >10 attempts against same account from same IP returns 429", async () => {
      resetAllAuthLimiters();

      // Valid login succeeds
      const ok = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "ratelimit.user@example.com", password: "CorrectPass123" },
      });
      assert.strictEqual(ok.status, 200);
      assert.ok(ok.data.token);

      // Next 9 failed attempts reach the 10-attempt per-(ip, email) threshold
      for (let i = 0; i < 9; i += 1) {
        const res = await api(baseUrl, "/auth/login", {
          method: "POST",
          body: { email: "ratelimit.user@example.com", password: "WrongPassword" },
        });
        assert.strictEqual(res.status, 401);
      }

      // 11th request for same email is blocked cleanly with 429
      const blocked = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "ratelimit.user@example.com", password: "WrongPassword" },
      });
      assert.strictEqual(blocked.status, 429);
      assert.strictEqual(blocked.data.code, "RATE_LIMITED");
      assert.strictEqual(blocked.data.token, undefined);

      // Different email still works under the 25-request IP spray ceiling
      const otherEmail = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "other.account@example.com", password: "WrongPassword" },
      });
      assert.strictEqual(otherEmail.status, 401);
    });

    await test("2b & 12. Login IP-wide spray ceiling triggers at 25 requests, stops loginAccountLimiter Map growth, and keeps /health & /schemes working", async () => {
      resetAllAuthLimiters();

      for (let i = 0; i < 25; i += 1) {
        const res = await api(baseUrl, "/auth/login", {
          method: "POST",
          body: { email: `spray${i}@example.com`, password: "Password123" },
        });
        assert.strictEqual(res.status, 401);
      }

      // Send 20 more distinct emails from same IP — all rejected by loginIpLimiter BEFORE loginAccountLimiter allocates entries
      for (let i = 25; i < 45; i += 1) {
        const ipBlocked = await api(baseUrl, "/auth/login", {
          method: "POST",
          body: { email: `spray${i}@example.com`, password: "Password123" },
        });
        assert.strictEqual(ipBlocked.status, 429);
        assert.strictEqual(ipBlocked.data.code, "RATE_LIMITED");
      }

      assert.strictEqual(
        authRoutes._rateLimitersForTesting.loginAccountLimiter._getStatsForTesting().size,
        25
      );

      // Unrelated APIs stay responsive
      const healthRes = await api(baseUrl, "/health");
      assert.strictEqual(healthRes.status, 200);
      const schemesRes = await api(baseUrl, "/schemes");
      assert.strictEqual(schemesRes.status, 200);
    });

    await test("3 & 4. Google Login (20/15m) & Google Registration (10/15m) are rate-limited separately and share generic /google buckets", async () => {
      resetAllAuthLimiters();

      // Google Login limiter hits 429 after 20 attempts (across /google/login & /google mode:'login')
      for (let i = 0; i < 15; i += 1) {
        const r = await api(baseUrl, "/auth/google/login", {
          method: "POST",
          body: { credential: "invalid-or-missing-aud-token" },
        });
        assert.notStrictEqual(r.status, 429);
      }
      for (let i = 0; i < 5; i += 1) {
        const r = await api(baseUrl, "/auth/google", {
          method: "POST",
          body: { credential: "invalid-or-missing-aud-token", mode: "login" },
        });
        assert.notStrictEqual(r.status, 429);
      }
      const gLoginBlocked = await api(baseUrl, "/auth/google/login", {
        method: "POST",
        body: { credential: "invalid-or-missing-aud-token" },
      });
      assert.strictEqual(gLoginBlocked.status, 429);
      assert.strictEqual(gLoginBlocked.data.code, "RATE_LIMITED");
      assert.strictEqual(gLoginBlocked.data.token, undefined);

      // Google Register limiter is still fresh and triggers at strict 10 attempts across /google/register + /google mode:'register'
      for (let i = 0; i < 7; i += 1) {
        const r = await api(baseUrl, "/auth/google/register", {
          method: "POST",
          body: { credential: "invalid-or-missing-aud-token" },
        });
        assert.notStrictEqual(r.status, 429);
      }
      for (let i = 0; i < 3; i += 1) {
        const r = await api(baseUrl, "/auth/google", {
          method: "POST",
          body: { credential: "invalid-or-missing-aud-token", mode: "register" },
        });
        assert.notStrictEqual(r.status, 429);
      }
      const gRegBlocked = await api(baseUrl, "/auth/google/register", {
        method: "POST",
        body: { credential: "invalid-or-missing-aud-token" },
      });
      assert.strictEqual(gRegBlocked.status, 429);
      assert.strictEqual(gRegBlocked.data.code, "RATE_LIMITED");
    });

    await test("5, 6, 7, 8, 9 & 10. Register (15), Verify-OTP (10/15), Resend-OTP (5), Forgot (5), Reset (10), Verify-Email (15) & Resend-Verification (5) enforce distinct limits", async () => {
      resetAllAuthLimiters();

      // Registration: 15 allowed -> 16th 429
      for (let i = 0; i < 15; i += 1) {
        const r = await api(baseUrl, "/auth/register", {
          method: "POST",
          body: { fullName: "", email: "bad", password: "123" },
        });
        assert.strictEqual(r.status, 400);
      }
      const regBlocked = await api(baseUrl, "/auth/register", {
        method: "POST",
        body: { fullName: "A", email: "a@b.com", password: "Password123" },
      });
      assert.strictEqual(regBlocked.status, 429);

      // Verify OTP: 10 per email -> 11th 429 while another email succeeds until 15 IP cap
      for (let i = 0; i < 10; i += 1) {
        const r = await api(baseUrl, "/auth/verify-otp", {
          method: "POST",
          body: { email: "otp.target@example.com", otp: "000000" },
        });
        assert.strictEqual(r.status, 400);
      }
      const otpAcctBlocked = await api(baseUrl, "/auth/verify-otp", {
        method: "POST",
        body: { email: "otp.target@example.com", otp: "000000" },
      });
      assert.strictEqual(otpAcctBlocked.status, 429);

      // Next 4 on second email pass per-account limiter and consume remaining 15 IP budget (10 + 1 + 4 = 15) -> 16th hits 429 IP cap
      for (let i = 0; i < 4; i += 1) {
        const r = await api(baseUrl, "/auth/verify-otp", {
          method: "POST",
          body: { email: "otp.other@example.com", otp: "000000" },
        });
        assert.strictEqual(r.status, 400);
      }
      const otpIpBlocked = await api(baseUrl, "/auth/verify-otp", {
        method: "POST",
        body: { email: "otp.third@example.com", otp: "000000" },
      });
      assert.strictEqual(otpIpBlocked.status, 429);

      // Resend OTP: 5 allowed -> 6th 429
      for (let i = 0; i < 5; i += 1) {
        const r = await api(baseUrl, "/auth/resend-otp", {
          method: "POST",
          body: { email: "unknown@example.com" },
        });
        assert.strictEqual(r.status, 200);
      }
      const resendBlocked = await api(baseUrl, "/auth/resend-otp", {
        method: "POST",
        body: { email: "unknown@example.com" },
      });
      assert.strictEqual(resendBlocked.status, 429);

      // Forgot Password: 5 allowed -> 6th 429
      for (let i = 0; i < 5; i += 1) {
        const r = await api(baseUrl, "/auth/forgot-password", {
          method: "POST",
          body: { email: "unknown.reset@example.com" },
        });
        assert.strictEqual(r.status, 200);
      }
      const forgotBlocked = await api(baseUrl, "/auth/forgot-password", {
        method: "POST",
        body: { email: "unknown.reset@example.com" },
      });
      assert.strictEqual(forgotBlocked.status, 429);

      // Reset Password: 10 allowed -> 11th 429
      for (let i = 0; i < 10; i += 1) {
        const r = await api(baseUrl, "/auth/reset-password", {
          method: "POST",
          body: { token: "short" },
        });
        assert.strictEqual(r.status, 400);
      }
      const resetBlocked = await api(baseUrl, "/auth/reset-password", {
        method: "POST",
        body: { token: "short" },
      });
      assert.strictEqual(resetBlocked.status, 429);

      // Verify Email: 15 allowed -> 16th 429 (POST required per SEC-08)
      for (let i = 0; i < 15; i += 1) {
        const r = await api(baseUrl, "/auth/verify-email", {
          method: "POST",
          body: { token: "badtoken" },
        });
        assert.strictEqual(r.status, 400);
      }
      const verifyEmailBlocked = await api(baseUrl, "/auth/verify-email", {
        method: "POST",
        body: { token: "badtoken" },
      });
      assert.strictEqual(verifyEmailBlocked.status, 429);

      // Resend Verification (authenticated): 5 allowed -> 6th 429
      for (let i = 0; i < 5; i += 1) {
        const r = await api(baseUrl, "/auth/resend-verification", {
          method: "POST",
          token: seededJwt,
        });
        assert.strictEqual(r.status, 200);
      }
      const resendVerifyBlocked = await api(baseUrl, "/auth/resend-verification", {
        method: "POST",
        token: seededJwt,
      });
      assert.strictEqual(resendVerifyBlocked.status, 429);
    });

    await test("13. Equivalent normalized emails (casing & whitespace) share the same rate-limit bucket on /login and /verify-otp", async () => {
      resetAllAuthLimiters();

      const loginVariants = [
        "User.Norm@Example.com",
        "user.norm@example.com",
        "  user.norm@example.com  ",
        "USER.NORM@EXAMPLE.COM",
        " user.Norm@example.COM",
      ];

      for (let i = 0; i < 10; i += 1) {
        const res = await api(baseUrl, "/auth/login", {
          method: "POST",
          body: {
            email: loginVariants[i % loginVariants.length],
            password: "WrongPassword123",
          },
        });
        assert.strictEqual(res.status, 401);
      }

      const loginBlocked = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "  USER.norm@example.COM ", password: "WrongPassword123" },
      });
      assert.strictEqual(loginBlocked.status, 429);
      assert.strictEqual(loginBlocked.data.code, "RATE_LIMITED");
      assert.strictEqual(
        authRoutes._rateLimitersForTesting.loginAccountLimiter._getStatsForTesting().size,
        1
      );

      // Same bucket sharing on /auth/verify-otp
      const otpVariants = [
        "Otp.Norm@Example.com",
        "otp.norm@example.com",
        "  otp.norm@example.com  ",
      ];
      for (let i = 0; i < 10; i += 1) {
        const res = await api(baseUrl, "/auth/verify-otp", {
          method: "POST",
          body: {
            email: otpVariants[i % otpVariants.length],
            otp: "000000",
          },
        });
        assert.strictEqual(res.status, 400);
      }
      const otpBlocked = await api(baseUrl, "/auth/verify-otp", {
        method: "POST",
        body: { email: " OTP.NORM@EXAMPLE.COM ", otp: "000000" },
      });
      assert.strictEqual(otpBlocked.status, 429);
      assert.strictEqual(otpBlocked.data.code, "RATE_LIMITED");
    });

    await test("14. Malformed email inputs (missing, null, non-string, >254 chars, objects) fall back to shared _missing_ bucket without crashing or bypassing", async () => {
      resetAllAuthLimiters();

      const oversizedEmail = `${"a".repeat(245)}@example.com`;
      const malformedEmails = [
        undefined,
        null,
        12345,
        true,
        ["arr@example.com"],
        oversizedEmail,
        { $ne: "" },
        { nested: "obj" },
        "",
        "   ",
      ];

      for (const badEmail of malformedEmails) {
        const body =
          badEmail === undefined
            ? { password: "Password123" }
            : { email: badEmail, password: "Password123" };
        const res = await api(baseUrl, "/auth/login", { method: "POST", body });
        if (badEmail === oversizedEmail) {
          assert.strictEqual(res.status, 401);
        } else {
          assert.strictEqual(res.status, 400);
        }
      }

      // 11th malformed payload hits shared ip:<ip>:email:_missing_ cap (10)
      const blocked = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: { $gt: "" }, password: "Password123" },
      });
      assert.strictEqual(blocked.status, 429);
      assert.strictEqual(blocked.data.code, "RATE_LIMITED");
      assert.strictEqual(
        authRoutes._rateLimitersForTesting.loginAccountLimiter._getStatsForTesting().size,
        1
      );

      // Legitimate distinct email on same IP still passes (10 malformed + 1 blocked < 25 IP ceiling)
      const normalRes = await api(baseUrl, "/auth/login", {
        method: "POST",
        body: { email: "ratelimit.user@example.com", password: "CorrectPass123" },
      });
      assert.strictEqual(normalRes.status, 200);
    });

    await test("15. Concurrent /auth/login burst (15 simultaneous requests) enforces threshold of 10 without race overshoot", async () => {
      resetAllAuthLimiters();

      const concurrentCalls = Array.from({ length: 15 }, () =>
        api(baseUrl, "/auth/login", {
          method: "POST",
          body: {
            email: "concurrent.sec02@example.com",
            password: "WrongPassword123",
          },
        })
      );

      const responses = await Promise.all(concurrentCalls);
      const allowedCount = responses.filter((r) => r.status === 401).length;
      const blockedCount = responses.filter(
        (r) => r.status === 429 && r.data?.code === "RATE_LIMITED"
      ).length;

      assert.strictEqual(allowedCount, 10);
      assert.strictEqual(blockedCount, 5);
    });

    await test("16. Google /auth/google routes unexpected/non-string/missing modes into stricter 10-request registration limiter", async () => {
      resetAllAuthLimiters();

      const nonLoginModes = [
        { mode: "ADMIN" },
        { mode: "ADMIN" },
        { mode: 123 },
        { mode: 123 },
        {},
        {},
        { mode: "register" },
        { mode: "register" },
        { mode: null },
        { mode: "unexpected" },
      ];

      for (const extra of nonLoginModes) {
        const res = await api(baseUrl, "/auth/google", {
          method: "POST",
          body: { credential: "invalid-google-jwt", ...extra },
        });
        assert.notStrictEqual(res.status, 429);
      }

      const blocked = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "invalid-google-jwt", mode: "ADMIN" },
      });
      assert.strictEqual(blocked.status, 429);
      assert.strictEqual(blocked.data.code, "RATE_LIMITED");
      assert.strictEqual(blocked.data.token, undefined);

      // Login mode retains separate 20-request bucket
      const loginModeRes = await api(baseUrl, "/auth/google", {
        method: "POST",
        body: { credential: "invalid-google-jwt", mode: "login" },
      });
      assert.notStrictEqual(loginModeRes.status, 429);
    });

    await test("17. On 429, downstream loginUser/bcrypt/Google verification is skipped and real endpoint rate-limit headers are emitted", async () => {
      resetAllAuthLimiters();

      const origBcryptCompare = bcrypt.compare;
      const origUserFindOne = User.findOne;
      const origVerifyIdToken = OAuth2Client.prototype.verifyIdToken;
      const prevGoogleClientId = process.env.GOOGLE_CLIENT_ID;
      process.env.GOOGLE_CLIENT_ID = "sec02-spy-client-id.apps.googleusercontent.com";

      let bcryptCalls = 0;
      let userFindOneCalls = 0;
      let verifyIdTokenCalls = 0;

      bcrypt.compare = function spyCompare(...args) {
        bcryptCalls += 1;
        return origBcryptCompare.apply(this, args);
      };
      User.findOne = function spyFindOne(...args) {
        userFindOneCalls += 1;
        return origUserFindOne.apply(this, args);
      };
      OAuth2Client.prototype.verifyIdToken = function spyVerifyIdToken(...args) {
        verifyIdTokenCalls += 1;
        return origVerifyIdToken.apply(this, args);
      };

      try {
        // Login: 10 attempts hit controller + bcrypt; check actual response headers on real /auth/login
        let tenthRes;
        for (let i = 0; i < 10; i += 1) {
          const r = await api(baseUrl, "/auth/login", {
            method: "POST",
            body: {
              email: "ratelimit.user@example.com",
              password: "WrongPassword",
            },
          });
          assert.strictEqual(r.status, 401);
          if (i === 0) {
            assert.strictEqual(r.headers.get("x-ratelimit-limit"), "10");
            assert.strictEqual(r.headers.get("x-ratelimit-remaining"), "9");
            assert.ok(Number(r.headers.get("x-ratelimit-reset")) > 0);
          }
          tenthRes = r;
        }
        assert.strictEqual(tenthRes.headers.get("x-ratelimit-remaining"), "0");
        assert.strictEqual(bcryptCalls, 10);
        assert.strictEqual(userFindOneCalls, 10);

        // 11th login request gets 429 WITHOUT executing loginUser DB lookup or bcrypt.compare
        bcryptCalls = 0;
        userFindOneCalls = 0;
        const blockedLogin = await api(baseUrl, "/auth/login", {
          method: "POST",
          body: {
            email: "ratelimit.user@example.com",
            password: "CorrectPass123",
          },
        });
        assert.strictEqual(blockedLogin.status, 429);
        assert.strictEqual(blockedLogin.data.code, "RATE_LIMITED");
        assert.strictEqual(blockedLogin.headers.get("x-ratelimit-limit"), "10");
        assert.strictEqual(blockedLogin.headers.get("x-ratelimit-remaining"), "0");
        assert.ok(Number(blockedLogin.headers.get("x-ratelimit-reset")) > 0);
        assert.ok(Number(blockedLogin.headers.get("retry-after")) >= 1);
        assert.strictEqual(bcryptCalls, 0, "bcrypt.compare must not execute on 429");
        assert.strictEqual(userFindOneCalls, 0, "loginUser DB query must not execute on 429");

        // Google: 10 attempts invoke OAuth2Client.verifyIdToken; 11th gets 429 WITHOUT verifyIdToken
        for (let i = 0; i < 10; i += 1) {
          const g = await api(baseUrl, "/auth/google/register", {
            method: "POST",
            body: { credential: "bad.jwt.token" },
          });
          assert.strictEqual(g.status, 401);
          if (i === 0) {
            assert.strictEqual(g.headers.get("x-ratelimit-limit"), "10");
            assert.strictEqual(g.headers.get("x-ratelimit-remaining"), "9");
            assert.ok(Number(g.headers.get("x-ratelimit-reset")) > 0);
          }
        }
        assert.strictEqual(verifyIdTokenCalls, 10);

        verifyIdTokenCalls = 0;
        userFindOneCalls = 0;
        const blockedGoogle = await api(baseUrl, "/auth/google/register", {
          method: "POST",
          body: { credential: "bad.jwt.token" },
        });
        assert.strictEqual(blockedGoogle.status, 429);
        assert.strictEqual(blockedGoogle.data.code, "RATE_LIMITED");
        assert.strictEqual(blockedGoogle.headers.get("x-ratelimit-limit"), "10");
        assert.strictEqual(blockedGoogle.headers.get("x-ratelimit-remaining"), "0");
        assert.ok(Number(blockedGoogle.headers.get("x-ratelimit-reset")) > 0);
        assert.ok(Number(blockedGoogle.headers.get("retry-after")) >= 1);
        assert.strictEqual(
          verifyIdTokenCalls,
          0,
          "Google verifyIdToken must not execute on 429"
        );
        assert.strictEqual(
          userFindOneCalls,
          0,
          "Google controller DB query must not execute on 429"
        );
      } finally {
        bcrypt.compare = origBcryptCompare;
        User.findOne = origUserFindOne;
        OAuth2Client.prototype.verifyIdToken = origVerifyIdToken;
        if (prevGoogleClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
        else process.env.GOOGLE_CLIENT_ID = prevGoogleClientId;
      }
    });

    await test("18. POST /api/auth/verify-email is throttled identically to GET (15/15m)", async () => {
      resetAllAuthLimiters();

      for (let i = 0; i < 15; i += 1) {
        const res = await api(baseUrl, "/auth/verify-email", {
          method: "POST",
          body: { token: "invalid-post-verification-token" },
        });
        assert.strictEqual(res.status, 400);
      }

      const blockedPost = await api(baseUrl, "/auth/verify-email", {
        method: "POST",
        body: { token: "invalid-post-verification-token" },
      });
      assert.strictEqual(blockedPost.status, 429);
      assert.strictEqual(blockedPost.data.code, "RATE_LIMITED");
      assert.strictEqual(blockedPost.headers.get("x-ratelimit-remaining"), "0");
      assert.ok(Number(blockedPost.headers.get("retry-after")) >= 1);
    });

    await test("19. SEC-01 /api/users/me/email/* routes enforce initiation (8/user), verify-otp (10/user & 15/IP), and resend-otp (5/user) limits", async () => {
      resetAllAuthLimiters();

      const ecUserA = await User.create({
        fullName: "EC Limit User A",
        email: "ec.limit.a@example.com",
        password: await bcrypt.hash("CorrectPass123", 10),
        authProvider: "local",
        emailVerified: true,
        tokenVersion: 0,
      });
      const ecUserB = await User.create({
        fullName: "EC Limit User B",
        email: "ec.limit.b@example.com",
        password: await bcrypt.hash("CorrectPass123", 10),
        authProvider: "local",
        emailVerified: true,
        tokenVersion: 0,
      });

      const tokA = jwt.sign({ _id: ecUserA._id, tokenVersion: 0 }, process.env.JWT_SECRET, {
        expiresIn: "1h",
      });
      const tokB = jwt.sign({ _id: ecUserB._id, tokenVersion: 0 }, process.env.JWT_SECRET, {
        expiresIn: "1h",
      });

      // 1) PUT /api/users/me emailChangeInitiateLimiter (8/user per 15m)
      for (let i = 0; i < 8; i += 1) {
        await User.updateOne({ _id: ecUserA._id }, { $unset: { pendingEmailOtpLastSentAt: 1 } });
        const res = await api(baseUrl, "/users/me", {
          method: "PUT",
          token: tokA,
          body: { email: `ec.target.a${i}@example.com`, currentPassword: "CorrectPass123" },
        });
        assert.strictEqual(res.status, 200);
      }

      await User.updateOne({ _id: ecUserA._id }, { $unset: { pendingEmailOtpLastSentAt: 1 } });
      const initBlocked = await api(baseUrl, "/users/me", {
        method: "PUT",
        token: tokA,
        body: { email: "ec.target.a9@example.com", currentPassword: "CorrectPass123" },
      });
      assert.strictEqual(initBlocked.status, 429);
      assert.strictEqual(initBlocked.data.code, "RATE_LIMITED");
      assert.ok(Number(initBlocked.headers.get("retry-after")) >= 1);

      // User B remains unaffected for initiation
      const initB = await api(baseUrl, "/users/me", {
        method: "PUT",
        token: tokB,
        body: { email: "ec.target.b0@example.com", currentPassword: "CorrectPass123" },
      });
      assert.strictEqual(initB.status, 200);

      // 2) POST /api/users/me/email/verify-otp: 10/user for User A -> 11th 429 (consumes 11th IP slot);
      // then 4 more for User B reach 15/IP ceiling -> 5th request for User B (16th IP hit) hits 429
      for (let i = 0; i < 10; i += 1) {
        const res = await api(baseUrl, "/users/me/email/verify-otp", {
          method: "POST",
          token: tokA,
          body: { otp: "badfmt" },
        });
        assert.strictEqual(res.status, 400);
      }
      const verifyUserABlocked = await api(baseUrl, "/users/me/email/verify-otp", {
        method: "POST",
        token: tokA,
        body: { otp: "badfmt" },
      });
      assert.strictEqual(verifyUserABlocked.status, 429);
      assert.strictEqual(verifyUserABlocked.data.code, "RATE_LIMITED");

      for (let i = 0; i < 4; i += 1) {
        const res = await api(baseUrl, "/users/me/email/verify-otp", {
          method: "POST",
          token: tokB,
          body: { otp: "badfmt" },
        });
        assert.strictEqual(res.status, 400);
      }
      const verifyIpBlocked = await api(baseUrl, "/users/me/email/verify-otp", {
        method: "POST",
        token: tokB,
        body: { otp: "badfmt" },
      });
      assert.strictEqual(verifyIpBlocked.status, 429);
      assert.strictEqual(verifyIpBlocked.data.code, "RATE_LIMITED");

      // 3) POST /api/users/me/email/resend-otp: 5/user for User B -> 6th 429
      for (let i = 0; i < 5; i += 1) {
        await User.updateOne({ _id: ecUserB._id }, { $unset: { pendingEmailOtpLastSentAt: 1 } });
        const res = await api(baseUrl, "/users/me/email/resend-otp", {
          method: "POST",
          token: tokB,
        });
        assert.strictEqual(res.status, 200);
      }
      await User.updateOne({ _id: ecUserB._id }, { $unset: { pendingEmailOtpLastSentAt: 1 } });
      const resendBlocked = await api(baseUrl, "/users/me/email/resend-otp", {
        method: "POST",
        token: tokB,
      });
      assert.strictEqual(resendBlocked.status, 429);
      assert.strictEqual(resendBlocked.data.code, "RATE_LIMITED");
    });
  } finally {
    emailService.resetTransporter();
    resetAllAuthLimiters();
    await new Promise((r) => server.close(r));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }

  console.log(`\nSEC-02 Auth Rate Limit tests complete: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Fatal test error:", err);
  process.exit(1);
});
