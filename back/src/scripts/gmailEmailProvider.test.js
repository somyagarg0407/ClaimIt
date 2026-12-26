/**
 * gmailEmailProvider.test.js
 *
 * Automated tests for Gmail API HTTPS email delivery:
 * 1. Gmail API OAuth 2.0 refresh-token authentication & token caching
 * 2. Automatic 401 access-token refresh & single retry
 * 3. Successful MIME base64url delivery via Gmail API HTTPS endpoint
 * 4. Registration OTP delivery through Gmail API (end-to-end with mocked fetch)
 * 5. Forgot-password email delivery through Gmail API (end-to-end with mocked fetch)
 * 6. Notification email delivery & retry scheduling through Gmail API
 * 7. Gmail API authentication failures (invalid_client, 401, 403 insufficient scope)
 * 8. Invalid or expired refresh token handling (invalid_grant)
 * 9. Network timeout handling (EMAIL_TIMEOUT_MS + AbortController -> ETIMEDOUT)
 * 10. Gmail API rate-limit (429) and temporary server (503) failure handling
 * 11. Safe logging, diagnostics & secret redaction (never logs tokens/secrets/recipient body)
 *
 * Uses mocked HTTP fetch; NEVER sends real emails.
 *
 * Run: npm run test:gmail-email (from back/)
 */

const assert = require("assert");
const http = require("http");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET =
  process.env.JWT_SECRET || "claimit_gmail_provider_test_jwt_secret_32_chars";
process.env.OTP_HASH_SECRET =
  process.env.OTP_HASH_SECRET || "claimit_gmail_provider_test_otp_secret_32_bytes";
process.env.CLIENT_URL = process.env.CLIENT_URL || "https://claimit.example";

const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_gmail_email"
);

const app = require("../app");
const User = require("../models/User.model");
const EmailDelivery = require("../models/EmailDelivery.model");
const authRoutes = require("../routes/auth.routes");
const emailService = require("../services/email.service");
const gmailEmailProvider = require("../services/providers/gmailEmail.provider");
const notificationService = require("../services/notification.service");
const { validateStartupConfig } = require("../config/env.config");
const {
  redactSensitiveText,
  sanitizeErrorForLog,
} = require("../middlewares/errorHandler.middleware");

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

function makeMockJsonResponse(status, bodyObj) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return bodyObj;
    },
  };
}

function requestJson(port, route, { method = "GET", body } = {}) {
  return new Promise((resolve, reject) => {
    const bodyStr = body !== undefined ? JSON.stringify(body) : undefined;
    const headers = {};
    if (bodyStr !== undefined) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = Buffer.byteLength(bodyStr);
    }

    const req = http.request(
      { hostname: "127.0.0.1", port, path: route, method, headers },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          let json = null;
          try {
            json = raw ? JSON.parse(raw) : null;
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, json, raw });
        });
      }
    );
    req.on("error", reject);
    if (bodyStr !== undefined) req.write(bodyStr);
    req.end();
  });
}

function decodeBase64UrlMime(rawB64Url) {
  return Buffer.from(rawB64Url, "base64url").toString("utf8");
}

function setDummyGmailEnv() {
  process.env.GMAIL_SENDER_EMAIL = "claimit.india@gmail.com";
  process.env.GMAIL_CLIENT_ID = "9876543210-testgmailclient.apps.googleusercontent.com";
  process.env.GMAIL_CLIENT_SECRET = "test_gmail_client_secret_value_XYZ";
  process.env.GMAIL_REFRESH_TOKEN = "1//test_gmail_refresh_token_secret_ABC";
  process.env.EMAIL_FROM = "claimit.india@gmail.com";
  process.env.EMAIL_FROM_NAME = "ClaimIt";
  process.env.EMAIL_TIMEOUT_MS = "5000";
}

async function run() {
  const envKeys = [
    "GMAIL_SENDER_EMAIL",
    "GMAIL_CLIENT_ID",
    "GMAIL_CLIENT_SECRET",
    "GMAIL_REFRESH_TOKEN",
    "EMAIL_FROM",
    "EMAIL_FROM_NAME",
    "EMAIL_TIMEOUT_MS",
  ];
  const savedEnv = new Map();
  for (const k of envKeys) {
    if (Object.prototype.hasOwnProperty.call(process.env, k)) {
      savedEnv.set(k, process.env[k]);
    }
  }

  let server;
  let port;
  const origConsoleError = console.error;

  console.log("\n--- Gmail API Email Provider & Integration Tests ---");

  try {
    await mongoose.connect(TEST_MONGO_URI);
    await mongoose.connection.dropDatabase();
    authRoutes._rateLimitersForTesting.resetAll();

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = server.address().port;

    await test("1. Gmail API OAuth refresh-token authentication caches access token and sends valid MIME email", async () => {
      emailService.resetTransporter();
      setDummyGmailEnv();

      const calls = [];
      emailService.setFetchForTesting(async (url, opts) => {
        calls.push({ url, opts });
        if (url === gmailEmailProvider.GMAIL_TOKEN_URL) {
          return makeMockJsonResponse(200, {
            access_token: "ya29.mock_access_token_one",
            expires_in: 3600,
            scope: gmailEmailProvider.GMAIL_SEND_SCOPE,
            token_type: "Bearer",
          });
        }
        if (url === gmailEmailProvider.GMAIL_SEND_URL) {
          return makeMockJsonResponse(200, {
            id: `gmail-msg-${calls.length}`,
            threadId: "thread-1",
          });
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

      const res1 = await emailService.sendMail({
        to: "citizen@example.com",
        subject: "Verify your email address — ClaimIt OTP",
        html: "<p>Hello Citizen</p>",
        text: "Hello Citizen",
      });

      const res2 = await emailService.sendMail({
        to: "citizen2@example.com",
        replyTo: "visitor@example.com",
        subject: "Second Email",
        html: "<p>Second</p>",
        text: "Second",
      });

      assert.strictEqual(res1.messageId, "gmail-msg-2");
      assert.deepStrictEqual(res1.accepted, ["citizen@example.com"]);
      assert.strictEqual(res2.messageId, "gmail-msg-3");

      // Only 1 token request should be made due to in-memory access-token caching
      const tokenCalls = calls.filter((c) => c.url === gmailEmailProvider.GMAIL_TOKEN_URL);
      const sendCalls = calls.filter((c) => c.url === gmailEmailProvider.GMAIL_SEND_URL);
      assert.strictEqual(tokenCalls.length, 1);
      assert.strictEqual(sendCalls.length, 2);

      // Verify OAuth2 form payload
      const tokenParams = new URLSearchParams(tokenCalls[0].opts.body);
      assert.strictEqual(tokenParams.get("grant_type"), "refresh_token");
      assert.strictEqual(tokenParams.get("client_id"), process.env.GMAIL_CLIENT_ID);
      assert.strictEqual(tokenParams.get("client_secret"), process.env.GMAIL_CLIENT_SECRET);
      assert.strictEqual(tokenParams.get("refresh_token"), process.env.GMAIL_REFRESH_TOKEN);

      // Verify Gmail API Authorization header & decoded MIME message
      assert.strictEqual(
        sendCalls[0].opts.headers.Authorization,
        "Bearer ya29.mock_access_token_one"
      );
      const rawBody1 = JSON.parse(sendCalls[0].opts.body).raw;
      const mime1 = decodeBase64UrlMime(rawBody1);
      assert.ok(mime1.includes('From: "ClaimIt" <claimit.india@gmail.com>'));
      assert.ok(mime1.includes("To: citizen@example.com"));
      assert.ok(mime1.includes("Reply-To: claimit.india@gmail.com"));
      assert.ok(mime1.includes("Subject: =?UTF-8?B?")); // Em-dash encoded cleanly via RFC 2047
      assert.ok(mime1.includes("Content-Type: multipart/alternative;"));

      const mime2 = decodeBase64UrlMime(JSON.parse(sendCalls[1].opts.body).raw);
      assert.ok(mime2.includes("Reply-To: visitor@example.com"));
    });

    await test("2. Gmail API 401 invalidates cached access token, refreshes once, and succeeds on retry", async () => {
      emailService.resetTransporter();
      setDummyGmailEnv();

      let tokenCount = 0;
      let sendCount = 0;

      emailService.setFetchForTesting(async (url, opts) => {
        if (url === gmailEmailProvider.GMAIL_TOKEN_URL) {
          tokenCount += 1;
          return makeMockJsonResponse(200, {
            access_token: `ya29.mock_token_${tokenCount}`,
            expires_in: 3600,
          });
        }
        if (url === gmailEmailProvider.GMAIL_SEND_URL) {
          sendCount += 1;
          if (sendCount === 1) {
            assert.strictEqual(opts.headers.Authorization, "Bearer ya29.mock_token_1");
            return makeMockJsonResponse(401, {
              error: { code: 401, message: "Invalid Credentials" },
            });
          }
          assert.strictEqual(opts.headers.Authorization, "Bearer ya29.mock_token_2");
          return makeMockJsonResponse(200, { id: "gmail-msg-retried-ok" });
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

      const result = await emailService.sendMail({
        to: "retry@example.com",
        subject: "Token Refresh Check",
        html: "<p>OK</p>",
        text: "OK",
      });

      assert.strictEqual(tokenCount, 2);
      assert.strictEqual(sendCount, 2);
      assert.strictEqual(result.messageId, "gmail-msg-retried-ok");
    });

    await test("3. Registration OTP delivery works end-to-end through Gmail API (mocked fetch)", async () => {
      emailService.resetTransporter();
      setDummyGmailEnv();
      authRoutes._rateLimitersForTesting.resetAll();

      const deliveredMimes = [];
      emailService.setFetchForTesting(async (url, opts) => {
        if (url === gmailEmailProvider.GMAIL_TOKEN_URL) {
          return makeMockJsonResponse(200, {
            access_token: "ya29.reg_otp_token",
            expires_in: 3600,
          });
        }
        if (url === gmailEmailProvider.GMAIL_SEND_URL) {
          deliveredMimes.push(decodeBase64UrlMime(JSON.parse(opts.body).raw));
          return makeMockJsonResponse(200, { id: "gmail-reg-otp-1" });
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

      const regRes = await requestJson(port, "/api/auth/register", {
        method: "POST",
        body: {
          fullName: "Asha Devi",
          email: "asha.otp@example.com",
          password: "StrongPassword123",
        },
      });

      assert.strictEqual(regRes.status, 201);
      assert.strictEqual(regRes.json?.requiresOtpVerification, true);
      assert.strictEqual(deliveredMimes.length, 1);
      assert.ok(deliveredMimes[0].includes('From: "ClaimIt" <claimit.india@gmail.com>'));
      assert.ok(deliveredMimes[0].includes("To: asha.otp@example.com"));
    });

    await test("4. Forgot-password email delivery works end-to-end through Gmail API (mocked fetch)", async () => {
      emailService.resetTransporter();
      setDummyGmailEnv();
      authRoutes._rateLimitersForTesting.resetAll();

      await User.create({
        fullName: "Vikram Reset",
        email: "vikram.reset@example.com",
        password: await bcrypt.hash("OldPass1234", 10),
        authProvider: "local",
        emailVerified: true,
        registrationOtpPending: false,
      });

      const deliveredMimes = [];
      emailService.setFetchForTesting(async (url, opts) => {
        if (url === gmailEmailProvider.GMAIL_TOKEN_URL) {
          return makeMockJsonResponse(200, {
            access_token: "ya29.reset_token",
            expires_in: 3600,
          });
        }
        if (url === gmailEmailProvider.GMAIL_SEND_URL) {
          deliveredMimes.push(decodeBase64UrlMime(JSON.parse(opts.body).raw));
          return makeMockJsonResponse(200, { id: "gmail-reset-1" });
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

      const forgotRes = await requestJson(port, "/api/auth/forgot-password", {
        method: "POST",
        body: { email: "vikram.reset@example.com" },
      });

      assert.strictEqual(forgotRes.status, 200);
      assert.strictEqual(deliveredMimes.length, 1);
      assert.ok(deliveredMimes[0].includes('From: "ClaimIt" <claimit.india@gmail.com>'));
      assert.ok(deliveredMimes[0].includes("To: vikram.reset@example.com"));
    });

    await test("5. Notification email delivery persists Gmail messageId and schedules safe retries on rate limits", async () => {
      emailService.resetTransporter();
      setDummyGmailEnv();

      const notifUser = await User.create({
        fullName: "Kiran Notif",
        email: "kiran.notif@example.com",
        password: await bcrypt.hash("NotifPass123", 10),
        authProvider: "local",
        emailVerified: true,
        registrationOtpPending: false,
        notificationPreferences: {
          applicationUpdates: { inApp: true, email: true },
        },
      });

      // A. Successful notification delivery through Gmail API
      emailService.setFetchForTesting(async (url) => {
        if (url === gmailEmailProvider.GMAIL_TOKEN_URL) {
          return makeMockJsonResponse(200, {
            access_token: "ya29.notif_token",
            expires_in: 3600,
          });
        }
        if (url === gmailEmailProvider.GMAIL_SEND_URL) {
          return makeMockJsonResponse(200, { id: "gmail-notif-msg-99" });
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

      const dispatchOk = await notificationService.dispatchNotification({
        userId: notifUser._id,
        schemeName: "PM-KISAN",
        category: "Application Updates",
        title: "Application Status Updated",
        message: "Your PM-KISAN status was updated.",
        dedupeKey: "gmail-notif-ok-1",
        skipAsyncTrigger: true,
      });
      assert.strictEqual(dispatchOk.emailQueued, true);

      const delivered = await notificationService.attemptEmailDelivery(
        dispatchOk.emailDeliveryId
      );
      assert.strictEqual(delivered.status, "Sent");
      assert.strictEqual(delivered.providerMessageId, "gmail-notif-msg-99");

      // B. Gmail 429 rate-limit failure schedules Pending retry without leaking secrets
      emailService.setFetchForTesting(async (url) => {
        if (url === gmailEmailProvider.GMAIL_TOKEN_URL) {
          return makeMockJsonResponse(200, {
            access_token: "ya29.notif_token",
            expires_in: 3600,
          });
        }
        if (url === gmailEmailProvider.GMAIL_SEND_URL) {
          return makeMockJsonResponse(429, {
            error: {
              code: 429,
              message: `Rate limit for ${process.env.GMAIL_CLIENT_SECRET}`,
              errors: [{ reason: "rateLimitExceeded" }],
            },
          });
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

      const dispatchRetry = await notificationService.dispatchNotification({
        userId: notifUser._id,
        schemeName: "PM-KISAN",
        category: "Application Updates",
        title: "Retry Check",
        message: "Checking 429 retry scheduling.",
        dedupeKey: "gmail-notif-retry-429",
        skipAsyncTrigger: true,
      });
      const retried = await notificationService.attemptEmailDelivery(
        dispatchRetry.emailDeliveryId
      );
      assert.strictEqual(retried.status, "Pending");
      assert.strictEqual(retried.attemptCount, 1);
      assert.ok(retried.nextRetryAt instanceof Date);
      assert.ok(retried.lastError.includes("rateLimitExceeded"));
      assert.ok(!retried.lastError.includes(process.env.GMAIL_CLIENT_SECRET));
      assert.ok(!retried.lastError.includes(process.env.GMAIL_REFRESH_TOKEN));

      const savedRow = await EmailDelivery.findById(dispatchRetry.emailDeliveryId).lean();
      assert.strictEqual(savedRow.status, "Pending");
    });

    await test("6. Invalid or expired refresh token (invalid_grant) fails cleanly with GMAIL_REFRESH_TOKEN_INVALID", async () => {
      emailService.resetTransporter();
      setDummyGmailEnv();

      emailService.setFetchForTesting(async (url) => {
        if (url === gmailEmailProvider.GMAIL_TOKEN_URL) {
          return makeMockJsonResponse(400, {
            error: "invalid_grant",
            error_description: "Token has been expired or revoked.",
          });
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

      await assert.rejects(
        () =>
          emailService.sendMail({
            to: "citizen@example.com",
            subject: "Invalid Grant Test",
            html: "<p>Hi</p>",
            text: "Hi",
          }),
        (err) =>
          err &&
          err.code === "GMAIL_REFRESH_TOKEN_INVALID" &&
          err.retryable === false &&
          !err.message.includes(process.env.GMAIL_REFRESH_TOKEN) &&
          !err.message.includes(process.env.GMAIL_CLIENT_SECRET)
      );
    });

    await test("7. Gmail API authentication failures (invalid_client & 403 insufficientPermissions) are classified safely", async () => {
      emailService.resetTransporter();
      setDummyGmailEnv();

      // A. invalid_client
      emailService.setFetchForTesting(async () =>
        makeMockJsonResponse(401, {
          error: "invalid_client",
          error_description: "The OAuth client was not found.",
        })
      );

      await assert.rejects(
        () =>
          emailService.sendMail({
            to: "citizen@example.com",
            subject: "Invalid Client",
            html: "<p>Hi</p>",
            text: "Hi",
          }),
        (err) => err && err.code === "GMAIL_OAUTH_CLIENT_INVALID" && err.retryable === false
      );

      // B. 403 insufficientPermissions
      emailService.resetTransporter();
      setDummyGmailEnv();
      emailService.setFetchForTesting(async (url) => {
        if (url === gmailEmailProvider.GMAIL_TOKEN_URL) {
          return makeMockJsonResponse(200, {
            access_token: "ya29.wrong_scope_token",
            expires_in: 3600,
          });
        }
        return makeMockJsonResponse(403, {
          error: {
            code: 403,
            status: "PERMISSION_DENIED",
            errors: [{ reason: "insufficientPermissions" }],
          },
        });
      });

      await assert.rejects(
        () =>
          emailService.sendMail({
            to: "citizen@example.com",
            subject: "Insufficient Scope",
            html: "<p>Hi</p>",
            text: "Hi",
          }),
        (err) => err && err.code === "GMAIL_INSUFFICIENT_SCOPE" && err.retryable === false
      );
    });

    await test("8. Network timeout triggers AbortController ETIMEDOUT and safely rolls back registration", async () => {
      emailService.resetTransporter();
      setDummyGmailEnv();
      process.env.EMAIL_TIMEOUT_MS = "35";
      authRoutes._rateLimitersForTesting.resetAll();

      const logged = [];
      console.error = (...args) => logged.push(args.join(" "));

      emailService.setFetchForTesting((_url, opts) => {
        return new Promise((_resolve, reject) => {
          opts.signal.addEventListener("abort", () => {
            const abortErr = new Error("Aborted");
            abortErr.name = "AbortError";
            reject(abortErr);
          });
        });
      });

      try {
        const res = await requestJson(port, "/api/auth/register", {
          method: "POST",
          body: {
            fullName: "Timeout Citizen",
            email: "timeout.citizen@example.com",
            password: "TimeoutPass123",
          },
        });

        assert.strictEqual(res.status, 502);
        assert.strictEqual(res.json?.code, "EMAIL_DELIVERY_FAILED");

        // Ensure uncommitted user is rolled back cleanly
        const userCount = await User.countDocuments({
          email: "timeout.citizen@example.com",
        });
        assert.strictEqual(userCount, 0);

        const logText = logged.join("\n");
        assert.ok(logText.includes("ETIMEDOUT"));
        assert.ok(!logText.includes(process.env.GMAIL_CLIENT_SECRET));
        assert.ok(!logText.includes(process.env.GMAIL_REFRESH_TOKEN));
      } finally {
        console.error = origConsoleError;
      }
    });

    await test("9. Gmail API rate-limit (429) and temporary server (503) errors are marked retryable", async () => {
      emailService.resetTransporter();
      setDummyGmailEnv();

      for (const [status, reason, expectedCode] of [
        [429, "rateLimitExceeded", "GMAIL_RATE_LIMITED"],
        [503, "backendError", "GMAIL_TEMPORARY_ERROR"],
      ]) {
        emailService.resetTransporter();
        setDummyGmailEnv();
        emailService.setFetchForTesting(async (url) => {
          if (url === gmailEmailProvider.GMAIL_TOKEN_URL) {
            return makeMockJsonResponse(200, {
              access_token: "ya29.temp_err_token",
              expires_in: 3600,
            });
          }
          return makeMockJsonResponse(status, {
            error: {
              code: status,
              errors: [{ reason }],
            },
          });
        });

        await assert.rejects(
          () =>
            emailService.sendMail({
              to: "citizen@example.com",
              subject: "Temp Failure",
              html: "<p>Hi</p>",
              text: "Hi",
            }),
          (err) => err && err.code === expectedCode && err.retryable === true
        );
      }
    });

    await test("10. Safe logging & redaction strips OAuth access/refresh tokens, Bearer tokens, and Gmail secrets", () => {
      setDummyGmailEnv();

      const rawErrText =
        `OAuth failed Bearer ya29.a0AfH6SMBxSecretAccessToken12345 ` +
        `refresh_token=1//04SecretRefreshTokenValue98765 ` +
        `client_secret=${process.env.GMAIL_CLIENT_SECRET} ` +
        `{"access_token":"ya29.InlineJsonAccessToken999","refresh_token":"1//InlineJsonRefresh999"}`;

      const redacted = redactSensitiveText(rawErrText, process.env);
      assert.ok(!redacted.includes("ya29.a0AfH6SMBxSecretAccessToken12345"));
      assert.ok(!redacted.includes("1//04SecretRefreshTokenValue98765"));
      assert.ok(!redacted.includes(process.env.GMAIL_CLIENT_SECRET));
      assert.ok(!redacted.includes("ya29.InlineJsonAccessToken999"));
      assert.ok(!redacted.includes("1//InlineJsonRefresh999"));

      const sanitized = sanitizeErrorForLog(
        Object.assign(new Error(rawErrText), { code: "GMAIL_AUTH_FAILED" }),
        process.env
      );
      assert.ok(sanitized.includes("GMAIL_AUTH_FAILED"));
      assert.ok(!sanitized.includes("SecretAccessToken"));
      assert.ok(!sanitized.includes("SecretRefreshToken"));
      assert.ok(!sanitized.includes(process.env.GMAIL_CLIENT_SECRET));

      const diag = emailService.getDeliveryDiagnostics();
      const diagJson = JSON.stringify(diag);
      assert.ok(!diagJson.includes(process.env.GMAIL_CLIENT_SECRET));
      assert.ok(!diagJson.includes(process.env.GMAIL_REFRESH_TOKEN));
    });

    await test("11. Contact email delivery (/api/contact) routes through Gmail API and preserves visitor Reply-To", async () => {
      emailService.resetTransporter();
      setDummyGmailEnv();
      const prevContactTo = process.env.CONTACT_TO_EMAIL;
      process.env.CONTACT_TO_EMAIL = "claimit.india@gmail.com";

      const deliveredMimes = [];
      emailService.setFetchForTesting(async (url, opts) => {
        if (url === gmailEmailProvider.GMAIL_TOKEN_URL) {
          return makeMockJsonResponse(200, {
            access_token: "ya29.contact_token",
            expires_in: 3600,
          });
        }
        if (url === gmailEmailProvider.GMAIL_SEND_URL) {
          deliveredMimes.push(decodeBase64UrlMime(JSON.parse(opts.body).raw));
          return makeMockJsonResponse(200, { id: "gmail-contact-1" });
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

      try {
        const res = await requestJson(port, "/api/contact", {
          method: "POST",
          body: {
            name: "Neha Citizen",
            email: "neha.visitor@example.com",
            topic: "Bug report",
            message: "Checking Gmail API HTTPS delivery for contact inquiries.",
          },
        });

        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.json?.success, true);
        assert.strictEqual(deliveredMimes.length, 1);
        assert.ok(deliveredMimes[0].includes('From: "ClaimIt" <claimit.india@gmail.com>'));
        assert.ok(deliveredMimes[0].includes("To: claimit.india@gmail.com"));
        assert.ok(deliveredMimes[0].includes("Reply-To: neha.visitor@example.com"));
      } finally {
        if (prevContactTo === undefined) delete process.env.CONTACT_TO_EMAIL;
        else process.env.CONTACT_TO_EMAIL = prevContactTo;
      }
    });

    await test("12. Startup env validation handles missing, incomplete, invalid, and Google-Sign-In-independent Gmail credentials safely", () => {
      const baseProdEnv = {
        NODE_ENV: "production",
        MONGO_URI: "mongodb+srv://u:p@cluster0.example.mongodb.net/claimit_prod",
        JWT_SECRET: "prod_jwt_secret_over_32_characters_long_0001",
        OTP_HASH_SECRET: "prod_otp_secret_over_32_characters_long_0002",
        CLIENT_URL: "https://claimit.example",
        TRUST_PROXY: "loopback",
        REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE: "true",
        GOOGLE_CLIENT_ID: "1111111111-signinclient.apps.googleusercontent.com",
      };

      // A. Missing Gmail credentials -> valid startup (non-blocking warning), emailConfigured=false
      const missingRes = validateStartupConfig({ env: { ...baseProdEnv } });
      assert.strictEqual(missingRes.valid, true);
      assert.strictEqual(missingRes.summary.emailConfigured, false);
      assert.strictEqual(missingRes.summary.googleOAuthConfigured, true);
      assert.ok(missingRes.warnings.some((w) => /Gmail API email credentials/i.test(w)));

      // B. Partial Gmail credentials -> valid startup (non-blocking warning), emailConfigured=false
      const partialRes = validateStartupConfig({
        env: {
          ...baseProdEnv,
          GMAIL_SENDER_EMAIL: "claimit.india@gmail.com",
          GMAIL_CLIENT_ID: "2222222222-gmailclient.apps.googleusercontent.com",
        },
      });
      assert.strictEqual(partialRes.valid, true);
      assert.strictEqual(partialRes.summary.emailConfigured, false);
      assert.ok(partialRes.warnings.some((w) => /incomplete/i.test(w)));

      // C. Invalid/placeholder/whitespace credentials -> fail startup cleanly (valid=false)
      const invalidCases = [
        { GMAIL_SENDER_EMAIL: "not-an-email" },
        { GMAIL_CLIENT_ID: "your_gmail_client_id" },
        { GMAIL_CLIENT_SECRET: "bad secret with space" },
        { GMAIL_REFRESH_TOKEN: "1//token\nnewline" },
        { EMAIL_TIMEOUT_MS: "-5" },
      ];
      for (const badOverride of invalidCases) {
        const badRes = validateStartupConfig({
          env: {
            ...baseProdEnv,
            GMAIL_SENDER_EMAIL: "claimit.india@gmail.com",
            GMAIL_CLIENT_ID: "2222222222-gmailclient.apps.googleusercontent.com",
            GMAIL_CLIENT_SECRET: "valid_client_secret_value",
            GMAIL_REFRESH_TOKEN: "1//valid_refresh_token_value",
            ...badOverride,
          },
        });
        assert.strictEqual(badRes.valid, false, `Expected failure for ${JSON.stringify(badOverride)}`);
      }

      // D. Matching GOOGLE_CLIENT_ID emits independence warning
      const sharedClientRes = validateStartupConfig({
        env: {
          ...baseProdEnv,
          GMAIL_SENDER_EMAIL: "claimit.india@gmail.com",
          GMAIL_CLIENT_ID: baseProdEnv.GOOGLE_CLIENT_ID,
          GMAIL_CLIENT_SECRET: "valid_client_secret_value",
          GMAIL_REFRESH_TOKEN: "1//valid_refresh_token_value",
        },
      });
      assert.strictEqual(sharedClientRes.valid, true);
      assert.ok(sharedClientRes.warnings.some((w) => /matches GOOGLE_CLIENT_ID/i.test(w)));

      // E. Local development (.env.example placeholders or missing credentials) never crashes startup,
      //    sets emailConfigured=false, and sendMail fails cleanly with 503 EMAIL_NOT_CONFIGURED.
      const devPlaceholderEnv = {
        NODE_ENV: "development",
        MONGO_URI: "mongodb://127.0.0.1:27017/claimit_local",
        JWT_SECRET: "local_dev_jwt_secret_12345",
        OTP_HASH_SECRET: "local_dev_otp_secret_12345",
        CLIENT_URL: "http://localhost:5173",
        GMAIL_SENDER_EMAIL: "claimit.india@gmail.com",
        GMAIL_CLIENT_ID: "your_gmail_client_id",
        GMAIL_CLIENT_SECRET: "your_gmail_client_secret",
        GMAIL_REFRESH_TOKEN: "your_gmail_refresh_token",
      };
      const devPlaceholderRes = validateStartupConfig({ env: devPlaceholderEnv });
      assert.strictEqual(devPlaceholderRes.valid, true);
      assert.strictEqual(devPlaceholderRes.summary.emailConfigured, false);
      assert.ok(devPlaceholderRes.warnings.some((w) => /placeholder/i.test(w)));

      const prevSendEnv = {
        GMAIL_SENDER_EMAIL: process.env.GMAIL_SENDER_EMAIL,
        GMAIL_CLIENT_ID: process.env.GMAIL_CLIENT_ID,
        GMAIL_CLIENT_SECRET: process.env.GMAIL_CLIENT_SECRET,
        GMAIL_REFRESH_TOKEN: process.env.GMAIL_REFRESH_TOKEN,
      };
      try {
        emailService.resetTransporter();
        process.env.GMAIL_SENDER_EMAIL = "claimit.india@gmail.com";
        process.env.GMAIL_CLIENT_ID = "your_gmail_client_id";
        process.env.GMAIL_CLIENT_SECRET = "your_gmail_client_secret";
        process.env.GMAIL_REFRESH_TOKEN = "your_gmail_refresh_token";
        assert.strictEqual(emailService.isEmailConfigured(), false);
      } finally {
        for (const [k, v] of Object.entries(prevSendEnv)) {
          if (v === undefined) delete process.env[k];
          else process.env[k] = v;
        }
      }

      // F. Same Gmail API config works identically in local dev with zero warnings
      const devValidRes = validateStartupConfig({
        env: {
          ...devPlaceholderEnv,
          JWT_SECRET: "local_dev_jwt_secret_at_least_32_characters_ok",
          GOOGLE_CLIENT_ID: "1111111111-signinclient.apps.googleusercontent.com",
          GEMINI_API_KEY: "dummy_local_gemini_key_placeholder",
          GMAIL_CLIENT_ID: "2222222222-gmailclient.apps.googleusercontent.com",
          GMAIL_CLIENT_SECRET: "valid_client_secret_value",
          GMAIL_REFRESH_TOKEN: "1//valid_refresh_token_value",
        },
      });
      assert.strictEqual(devValidRes.valid, true);
      assert.strictEqual(devValidRes.summary.emailConfigured, true);
      assert.deepStrictEqual(devValidRes.warnings, []);
    });
  } finally {
    console.error = origConsoleError;
    emailService.resetTransporter();
    authRoutes._rateLimitersForTesting.resetAll();

    for (const k of envKeys) {
      if (savedEnv.has(k)) process.env[k] = savedEnv.get(k);
      else delete process.env[k];
    }

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  }

  console.log(`\nGmail API Email Provider tests complete: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Fatal Gmail API test error:", err);
  process.exit(1);
});
