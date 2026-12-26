/**
 * productionErrorHandling.test.js
 *
 * Automated security & lifecycle tests for SEC-07:
 * Production Error Handling & Startup Configuration Validation.
 *
 * Run: npm run test:production-security (from back/)
 */

const assert = require("assert");
const EventEmitter = require("events");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET =
  process.env.JWT_SECRET || "claimit_sec07_test_jwt_secret_at_least_32_chars";
process.env.OTP_HASH_SECRET =
  process.env.OTP_HASH_SECRET || "claimit_sec07_otp_hmac_secret_32_bytes_ok";
process.env.CLIENT_URL = process.env.CLIENT_URL || "https://claimit.example";

const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_sec07_prod"
);

const app = require("../app");
const User = require("../models/User.model");
const emailService = require("../services/email.service");
const authRoutes = require("../routes/auth.routes");
const { connectDB, disconnectDB } = require("../config/db");
const {
  normalizeOrigin,
  parseOriginUrl,
  validateStartupConfig,
  assertValidStartupConfig,
} = require("../config/env.config");
const {
  securityHeadersMiddleware,
} = require("../config/securityHeaders.config");
const {
  GENERIC_SERVER_ERROR_MESSAGE,
  redactSensitiveText,
  sanitizeErrorForLog,
  forwardUnexpectedError,
  requestIdMiddleware,
  notFoundHandler,
  errorHandler,
} = require("../middlewares/errorHandler.middleware");
const {
  startServer,
  shutdownServer,
  registerProcessHandlers,
} = require("../server");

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

function requestHttp(port, route, { method = "GET", bodyStr, headers = {}, token } = {}) {
  return new Promise((resolve, reject) => {
    const reqHeaders = { ...headers };
    if (bodyStr !== undefined) {
      if (!reqHeaders["Content-Type"]) {
        reqHeaders["Content-Type"] = "application/json";
      }
      reqHeaders["Content-Length"] = Buffer.byteLength(bodyStr);
    }
    if (token) {
      reqHeaders.Authorization = `Bearer ${token}`;
    }

    const req = http.request(
      { hostname: "127.0.0.1", port, path: route, method, headers: reqHeaders },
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
            // non-JSON
          }
          resolve({ status: res.statusCode, headers: res.headers, raw, json });
        });
      }
    );
    req.on("error", reject);
    if (bodyStr !== undefined) req.write(bodyStr);
    req.end();
  });
}

function buildValidProdEnv(overrides = {}) {
  return {
    NODE_ENV: "production",
    MONGO_URI: "mongodb://127.0.0.1:27017/claimit_test_sec07_prod",
    JWT_SECRET: "prod_super_strong_jwt_secret_key_over_32_characters_01",
    OTP_HASH_SECRET: "prod_super_strong_otp_hmac_secret_over_32_characters_02",
    CLIENT_URL: "https://claimit.example",
    TRUST_PROXY: "loopback",
    ...overrides,
  };
}

async function run() {
  const prevNodeEnv = process.env.NODE_ENV;
  const originalConsoleError = console.error;
  const originalConsoleWarn = console.warn;
  const originalConsoleLog = console.log;

  // Isolate SEC-07 assertions from any keys loaded into process.env from back/.env via server.js's dotenv.config()
  const ENV_KEYS_TO_ISOLATE = [
    "CSP_REPORT_ONLY",
    "CSP_CONNECT_SOURCES",
    "PORT",
    "HOST",
    "ALLOWED_ORIGINS",
    "TRUST_PROXY",
    "MONGO_URI",
    "MONGO_MAX_POOL_SIZE",
    "MONGO_MIN_POOL_SIZE",
    "GOOGLE_CLIENT_ID",
    "GMAIL_SENDER_EMAIL",
    "GMAIL_CLIENT_ID",
    "GMAIL_CLIENT_SECRET",
    "GMAIL_REFRESH_TOKEN",
    "EMAIL_TIMEOUT_MS",
    "EMAIL_PROVIDER",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USER",
    "SMTP_PASS",
    "SMTP_TIMEOUT_MS",
    "EMAIL_FROM",
    "EMAIL_FROM_NAME",
    "CONTACT_TO_EMAIL",
    "GEMINI_API_KEY",
    "ADMIN_API_KEY",
    "REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE",
  ];
  const savedIsolatedEnv = new Map();
  for (const key of ENV_KEYS_TO_ISOLATE) {
    if (Object.prototype.hasOwnProperty.call(process.env, key)) {
      savedIsolatedEnv.set(key, process.env[key]);
      delete process.env[key];
    }
  }

  // Build isolated Express harness mirroring app.js middleware + test-only error routes
  const harness = express();
  harness.disable("x-powered-by");
  harness.use(requestIdMiddleware);
  harness.use(securityHeadersMiddleware);
  harness.use(express.json({ limit: "2kb" }));

  harness.get("/sync-boom", () => {
    throw new Error(
      "Crash at E:\\ClaimIt AG\\back\\src\\secret.js JWT_SECRET=super_secret mongodb://admin:pw@db.local/app"
    );
  });
  harness.get("/async-boom", async () => {
    throw new Error(
      "Async failure /var/app/node_modules/mongoose/lib/query.js AIzaSyDemoSecretKey1234567890123"
    );
  });
  harness.get("/db-dup", async () => {
    const err = new Error("E11000 duplicate key error collection: claimit.users index: email_1");
    err.code = 11000;
    throw err;
  });
  harness.get("/db-cast", async () => {
    const err = new Error("Cast to ObjectId failed for value \"bad\" at path \"_id\"");
    err.name = "CastError";
    throw err;
  });
  harness.get("/db-down", async () => {
    const err = new Error("connect ECONNREFUSED 127.0.0.1:27017");
    err.name = "MongoServerSelectionError";
    throw err;
  });
  harness.get("/bad-input", () => {
    const err = new Error("Please provide a valid scheme category.");
    err.statusCode = 400;
    err.code = "INVALID_CATEGORY";
    throw err;
  });
  harness.get("/unsafe-400", () => {
    const err = new Error("Failed reading C:\\secret\\file.txt E11000");
    err.statusCode = 400;
    throw err;
  });
  harness.use(notFoundHandler);
  harness.use(errorHandler);

  const harnessServer = harness.listen(0, "127.0.0.1");
  await new Promise((r) => harnessServer.once("listening", r));
  const harnessPort = harnessServer.address().port;

  const appServer = app.listen(0, "127.0.0.1");
  await new Promise((r) => appServer.once("listening", r));
  const appPort = appServer.address().port;

  console.log("\n--- SEC-07 Production Error Handling, Startup Config & Readiness Tests ---");

  try {
    await test("1, 2, 3, 4, 5 & 10. Production 500 errors return safe JSON, hide stack/paths/DB/secrets, and keep security headers", async () => {
      process.env.NODE_ENV = "production";
      const prevJwt = process.env.JWT_SECRET;
      process.env.JWT_SECRET = "super_secret_runtime_value_for_redaction_test";
      const capturedErrorLogs = [];
      console.error = (...args) => {
        capturedErrorLogs.push(args.join(" "));
      };

      try {
        for (const path of ["/sync-boom", "/async-boom"]) {
          const res = await requestHttp(harnessPort, path);
          assert.strictEqual(res.status, 500);
          assert.strictEqual(res.json?.success, false);
          assert.strictEqual(res.json?.code, "INTERNAL_SERVER_ERROR");
          assert.strictEqual(res.json?.message, GENERIC_SERVER_ERROR_MESSAGE);
          assert.ok(typeof res.json?.errorId === "string" && res.json.errorId.length >= 16);
          assert.strictEqual(res.json?.stack, undefined);
          assert.ok(!res.raw.includes("<!DOCTYPE html>"));
          assert.ok(!res.raw.includes("ClaimIt AG"));
          assert.ok(!res.raw.includes("/var/app"));
          assert.ok(!res.raw.includes("super_secret"));
          assert.ok(!res.raw.includes("mongodb://"));
          assert.ok(!res.raw.includes("AIzaSy"));
          assert.strictEqual(res.headers["x-content-type-options"], "nosniff");
          assert.strictEqual(res.headers["x-frame-options"], "DENY");
          assert.ok(res.headers["content-security-policy"]);
        }

        // Verify server logs also redacted secrets
        const combinedLogs = capturedErrorLogs.join("\n");
        assert.ok(!combinedLogs.includes("super_secret_runtime_value_for_redaction_test"));
        assert.ok(!combinedLogs.includes("admin:pw@"));
        assert.ok(!combinedLogs.includes("AIzaSyDemoSecretKey1234567890123"));
      } finally {
        console.error = originalConsoleError;
        process.env.JWT_SECRET = prevJwt;
      }
    });

    await test("4b. Database errors (duplicate 11000, CastError, MongoServerSelectionError) never expose DB internals", async () => {
      process.env.NODE_ENV = "production";

      const dup = await requestHttp(harnessPort, "/db-dup");
      assert.strictEqual(dup.status, 409);
      assert.strictEqual(dup.json?.code, "DUPLICATE_RESOURCE");
      assert.ok(!dup.raw.includes("E11000"));
      assert.ok(!dup.raw.includes("claimit.users"));

      const cast = await requestHttp(harnessPort, "/db-cast");
      assert.strictEqual(cast.status, 400);
      assert.strictEqual(cast.json?.code, "INVALID_ID");
      assert.ok(!cast.raw.includes("ObjectId"));

      const down = await requestHttp(harnessPort, "/db-down");
      assert.strictEqual(down.status, 503);
      assert.strictEqual(down.json?.code, "SERVICE_UNAVAILABLE");
      assert.ok(!down.raw.includes("27017"));
    });

    await test("6. Safe 4xx validation errors preserve message while unsafe 4xx messages are masked", async () => {
      const safe400 = await requestHttp(harnessPort, "/bad-input");
      assert.strictEqual(safe400.status, 400);
      assert.strictEqual(safe400.json?.code, "INVALID_CATEGORY");
      assert.strictEqual(safe400.json?.message, "Please provide a valid scheme category.");

      const masked400 = await requestHttp(harnessPort, "/unsafe-400");
      assert.strictEqual(masked400.status, 400);
      assert.strictEqual(masked400.json?.message, "Invalid request.");
      assert.ok(!masked400.raw.includes("C:\\secret"));
    });

    await test("7, 8 & 10. Real app unknown routes return JSON 404, malformed JSON returns 400, oversized returns 413, all with security headers", async () => {
      process.env.NODE_ENV = "production";

      const unknownApi = await requestHttp(appPort, "/api/unknown-sec07-route");
      assert.strictEqual(unknownApi.status, 404);
      assert.strictEqual(unknownApi.json?.success, false);
      assert.strictEqual(unknownApi.json?.code, "NOT_FOUND");
      assert.ok(!unknownApi.raw.includes("<!DOCTYPE html>"));
      assert.strictEqual(unknownApi.headers["x-content-type-options"], "nosniff");
      assert.ok(unknownApi.headers["content-security-policy"]);

      const unknownRoot = await requestHttp(appPort, "/completely-missing");
      assert.strictEqual(unknownRoot.status, 404);
      assert.strictEqual(unknownRoot.json?.code, "NOT_FOUND");

      const badJson = await requestHttp(appPort, "/api/auth/login", {
        method: "POST",
        bodyStr: "{bad-json",
      });
      assert.strictEqual(badJson.status, 400);
      assert.strictEqual(badJson.json?.code, "INVALID_JSON");
      assert.strictEqual(badJson.headers["x-content-type-options"], "nosniff");

      const hugeBody = await requestHttp(harnessPort, "/bad-input", {
        method: "POST",
        bodyStr: JSON.stringify({ data: "x".repeat(4096) }),
      });
      assert.strictEqual(hugeBody.status, 413);
      assert.strictEqual(hugeBody.json?.code, "PAYLOAD_TOO_LARGE");
    });

    await test("9. Errors after headersSent delegate to next(err) without attempting duplicate response", () => {
      let nextCalledWith = null;
      let statusCalled = false;
      const err = new Error("Late failure");
      errorHandler(
        err,
        { method: "GET", originalUrl: "/late" },
        {
          headersSent: true,
          status() {
            statusCalled = true;
            return this;
          },
          json() {
            statusCalled = true;
            return this;
          },
        },
        (forwarded) => {
          nextCalledWith = forwarded;
        }
      );
      assert.strictEqual(statusCalled, false);
      assert.strictEqual(nextCalledWith, err);
    });

    await test("5b. redactSensitiveText strips Mongo credentials, Bearer JWTs, raw JWTs, Gemini keys, and configured env secrets", () => {
      const sampleEnv = {
        JWT_SECRET: "my_super_secret_jwt_key_1234567890",
        SMTP_PASS: "smtp_app_password_9876",
      };
      const raw =
        "Failed connecting mongodb+srv://dbuser:dbpass@cluster0.mongodb.net/db with Bearer eyJhbGciOiJIUzI1NiJ9.eyJfaWQiOiIxMjMifQ.sig1234567890 key=AIzaSySecretDemoToken1234567890 my_super_secret_jwt_key_1234567890 smtp_app_password_9876";
      const redacted = redactSensitiveText(raw, sampleEnv);
      assert.ok(!redacted.includes("dbpass"));
      assert.ok(!redacted.includes("sig1234567890"));
      assert.ok(!redacted.includes("AIzaSySecretDemoToken1234567890"));
      assert.ok(!redacted.includes("my_super_secret_jwt_key_1234567890"));
      assert.ok(!redacted.includes("smtp_app_password_9876"));
    });

    await test("11, 12 & 13. Startup validation rejects missing MongoDB, weak/missing/placeholder JWT_SECRET & OTP_HASH_SECRET in production", () => {
      const missingMongo = validateStartupConfig({
        env: buildValidProdEnv({ MONGO_URI: "" }),
      });
      assert.strictEqual(missingMongo.valid, false);
      assert.ok(missingMongo.errors.some((e) => /MONGO_URI/i.test(e)));

      const placeholderMongo = validateStartupConfig({
        env: buildValidProdEnv({ MONGO_URI: "your_mongodb_connection_string" }),
      });
      assert.strictEqual(placeholderMongo.valid, false);

      const weakJwt = validateStartupConfig({
        env: buildValidProdEnv({ JWT_SECRET: "short_secret" }),
      });
      assert.strictEqual(weakJwt.valid, false);
      assert.ok(weakJwt.errors.some((e) => /JWT_SECRET/i.test(e)));

      const lowDiversityJwt = validateStartupConfig({
        env: buildValidProdEnv({ JWT_SECRET: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }),
      });
      assert.strictEqual(lowDiversityJwt.valid, false);

      const placeholderJwt = validateStartupConfig({
        env: buildValidProdEnv({ JWT_SECRET: "your_jwt_secret" }),
      });
      assert.strictEqual(placeholderJwt.valid, false);

      const placeholderOtp = validateStartupConfig({
        env: buildValidProdEnv({
          OTP_HASH_SECRET: "generate_a_strong_random_secret_at_least_32_chars",
        }),
      });
      assert.strictEqual(placeholderOtp.valid, false);

      // Ensure secret values themselves never appear in error messages
      assert.throws(
        () =>
          assertValidStartupConfig({
            env: buildValidProdEnv({
              JWT_SECRET: "too_short_secret_abc",
            }),
            logger: { warn() {} },
          }),
        (err) => {
          assert.strictEqual(err.code, "INVALID_STARTUP_CONFIG");
          assert.ok(!err.message.includes("too_short_secret_abc"));
          return true;
        }
      );
    });

    await test("14, 15, 16, 17 & 18. Valid config passes; optional Gemini/Gmail API work cleanly; Google OAuth, CORS & SEC-03 proxy validated", () => {
      const valid = validateStartupConfig({ env: buildValidProdEnv() });
      assert.strictEqual(valid.valid, true);
      assert.strictEqual(valid.summary.aiConfigured, false);
      assert.strictEqual(valid.summary.emailConfigured, false);
      assert.strictEqual(valid.summary.googleOAuthConfigured, false);

      const badEmailTimeout = validateStartupConfig({
        env: buildValidProdEnv({ EMAIL_TIMEOUT_MS: "999999" }),
      });
      assert.strictEqual(badEmailTimeout.valid, false);

      const badGoogle = validateStartupConfig({
        env: buildValidProdEnv({ GOOGLE_CLIENT_ID: "your_google_client_id" }),
      });
      assert.strictEqual(badGoogle.valid, false);

      const goodGoogle = validateStartupConfig({
        env: buildValidProdEnv({
          GOOGLE_CLIENT_ID: "1234567890-abcdefg.apps.googleusercontent.com",
        }),
      });
      assert.strictEqual(goodGoogle.valid, true);
      assert.strictEqual(goodGoogle.summary.googleOAuthConfigured, true);

      const missingCorsProd = validateStartupConfig({
        env: buildValidProdEnv({ CLIENT_URL: "", ALLOWED_ORIGINS: "" }),
      });
      assert.strictEqual(missingCorsProd.valid, false);

      const unsafeProxy = validateStartupConfig({
        env: buildValidProdEnv({ TRUST_PROXY: "true" }),
      });
      assert.strictEqual(unsafeProxy.valid, false);
    });

    await test("18b. Frontend CORS origin validation accepts trailing slashes and rejects paths, queries, fragments & credentials", () => {
      assert.strictEqual(normalizeOrigin(" https://claimit.example/// "), "https://claimit.example");

      const validOrigins = [
        "https://claimit.example",
        "https://claimit.example/",
        "https://claimit.example///",
        "https://app.claimit.example:8443/",
        "http://localhost:5173/",
      ];

      for (const origin of validOrigins) {
        assert.ok(parseOriginUrl(origin), `Expected valid origin: ${origin}`);
      }

      const validProd = validateStartupConfig({
        env: buildValidProdEnv({
          CLIENT_URL: "https://claimit.example/",
          ALLOWED_ORIGINS: "https://www.claimit.example///,https://app.claimit.example:8443",
        }),
      });
      assert.strictEqual(validProd.valid, true);

      const invalidOrigins = [
        "https://claimit.example/app",
        "https://claimit.example/app/",
        "https://claimit.example?token=123",
        "https://claimit.example/?",
        "https://claimit.example?",
        "https://claimit.example#fragment",
        "https://claimit.example/#",
        "https://claimit.example#",
        "https://user:supersecretpass@claimit.example",
        "https://user@claimit.example/",
        "https://@claimit.example",
        "ftp://claimit.example",
        "javascript:alert(1)",
        "https:claimit.example",
      ];

      for (const badOrigin of invalidOrigins) {
        assert.strictEqual(
          parseOriginUrl(badOrigin),
          null,
          `Expected invalid origin to be rejected: ${badOrigin}`
        );

        const resClient = validateStartupConfig({
          env: buildValidProdEnv({ CLIENT_URL: badOrigin }),
        });
        assert.strictEqual(resClient.valid, false, `CLIENT_URL should fail for ${badOrigin}`);
        assert.ok(
          !resClient.errors.join("\n").includes("supersecretpass"),
          "Validation error must never leak credentials"
        );

        const resAllowed = validateStartupConfig({
          env: buildValidProdEnv({
            ALLOWED_ORIGINS: `https://claimit.example,${badOrigin}`,
          }),
        });
        assert.strictEqual(
          resAllowed.valid,
          false,
          `ALLOWED_ORIGINS should fail for ${badOrigin}`
        );
      }
    });

    await test("18c. Runtime CORS canonicalizes host case, default ports (:80/:443) and trailing slashes while preserving protocols, non-default ports & dev localhost", async () => {
      assert.strictEqual(app._internal.normalizeOrigin, normalizeOrigin);
      assert.strictEqual(normalizeOrigin("https://CLAIMIT.example.com"), "https://claimit.example.com");
      assert.strictEqual(normalizeOrigin("https://claimit.example.com:443"), "https://claimit.example.com");
      assert.strictEqual(normalizeOrigin("https://CLAIMIT.example.com:443///"), "https://claimit.example.com");
      assert.strictEqual(normalizeOrigin("http://CLAIMIT.example.com:80/"), "http://claimit.example.com");
      assert.strictEqual(normalizeOrigin("https://claimit.example.com:8443/"), "https://claimit.example.com:8443");
      assert.strictEqual(normalizeOrigin("http://claimit.example.com:443"), "http://claimit.example.com:443");
      assert.strictEqual(normalizeOrigin("https://claimit.example.com/path"), "");
      assert.strictEqual(normalizeOrigin("https://claimit.example.com?a=1"), "");
      assert.strictEqual(normalizeOrigin("https://claimit.example.com#frag"), "");
      assert.strictEqual(normalizeOrigin("https://user:pass@claimit.example.com"), "");

      const savedClientUrl = process.env.CLIENT_URL;
      const savedAllowedOrigins = process.env.ALLOWED_ORIGINS;
      const savedEnv = process.env.NODE_ENV;
      try {
        process.env.NODE_ENV = "production";
        process.env.CLIENT_URL = "https://CLAIMIT.example.com:443/";
        process.env.ALLOWED_ORIGINS =
          "http://PORT80.example.com:80///,https://custom.example.com:8443,https://badpath-only.example.com/app";

        const allowedSet = app._internal.buildAllowedOrigins();
        assert.ok(allowedSet.has("https://claimit.example.com"));
        assert.ok(allowedSet.has("http://port80.example.com"));
        assert.ok(allowedSet.has("https://custom.example.com:8443"));
        assert.strictEqual(
          allowedSet.has("https://badpath-only.example.com"),
          false,
          "Invalid configured origin with path must not be added to runtime CORS allowlist"
        );

        // Equivalent origins allowed regardless of casing, default port, or trailing slash
        assert.strictEqual(app._internal.isOriginAllowed("https://claimit.example.com", allowedSet), true);
        assert.strictEqual(app._internal.isOriginAllowed("https://CLAIMIT.EXAMPLE.COM:443", allowedSet), true);
        assert.strictEqual(app._internal.isOriginAllowed("http://port80.example.com", allowedSet), true);
        assert.strictEqual(app._internal.isOriginAllowed("http://PORT80.example.com:80", allowedSet), true);
        assert.strictEqual(app._internal.isOriginAllowed("https://custom.example.com:8443", allowedSet), true);

        // Distinct protocols, distinct non-default ports, and invalid origins stay rejected
        assert.strictEqual(app._internal.isOriginAllowed("http://claimit.example.com", allowedSet), false);
        assert.strictEqual(app._internal.isOriginAllowed("https://port80.example.com", allowedSet), false);
        assert.strictEqual(app._internal.isOriginAllowed("https://claimit.example.com:8443", allowedSet), false);
        assert.strictEqual(app._internal.isOriginAllowed("https://custom.example.com", allowedSet), false);
        assert.strictEqual(app._internal.isOriginAllowed("https://badpath-only.example.com", allowedSet), false);
        assert.strictEqual(app._internal.isOriginAllowed("https://claimit.example.com/app", allowedSet), false);
        assert.strictEqual(app._internal.isOriginAllowed("https://claimit.example.com?q=1", allowedSet), false);
        assert.strictEqual(app._internal.isOriginAllowed("https://claimit.example.com#h", allowedSet), false);
        assert.strictEqual(app._internal.isOriginAllowed("https://user:pass@claimit.example.com", allowedSet), false);
        assert.strictEqual(app._internal.isOriginAllowed("null", allowedSet), false);

        // Live HTTP check over appServer
        const okRes = await requestHttp(appPort, "/api/health", {
          headers: { Origin: "https://claimit.example.com" },
        });
        assert.strictEqual(okRes.status, 200);
        assert.strictEqual(okRes.headers["access-control-allow-origin"], "https://claimit.example.com");

        const okPort80Res = await requestHttp(appPort, "/api/health", {
          headers: { Origin: "http://port80.example.com" },
        });
        assert.strictEqual(okPort80Res.status, 200);
        assert.strictEqual(okPort80Res.headers["access-control-allow-origin"], "http://port80.example.com");

        const wrongProtoRes = await requestHttp(appPort, "/api/health", {
          headers: { Origin: "http://claimit.example.com" },
        });
        assert.strictEqual(wrongProtoRes.status, 403);

        const wrongPortRes = await requestHttp(appPort, "/api/health", {
          headers: { Origin: "https://claimit.example.com:8443" },
        });
        assert.strictEqual(wrongPortRes.status, 403);

        // Development localhost / LAN origins preserved
        process.env.NODE_ENV = "development";
        assert.strictEqual(app._internal.isOriginAllowed("http://localhost:5173"), true);
        assert.strictEqual(app._internal.isOriginAllowed("http://LOCALHOST:5173"), true);
        assert.strictEqual(app._internal.isOriginAllowed("http://127.0.0.1:4173"), true);
        assert.strictEqual(app._internal.isOriginAllowed("http://192.168.1.42:5173"), true);
      } finally {
        if (savedClientUrl === undefined) delete process.env.CLIENT_URL;
        else process.env.CLIENT_URL = savedClientUrl;
        if (savedAllowedOrigins === undefined) delete process.env.ALLOWED_ORIGINS;
        else process.env.ALLOWED_ORIGINS = savedAllowedOrigins;
        if (savedEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = savedEnv;
      }
    });

    await test("19 & 20. Readiness (/api/ready) reflects MongoDB connection state, protected traffic rejects when disconnected, and startServer/shutdownServer lifecycle is safe", async () => {
      await disconnectDB();

      // Disconnected state: /api/health stays 200 liveness, /api/ready returns 503 DATABASE_UNAVAILABLE
      const healthDisconnected = await requestHttp(appPort, "/api/health");
      assert.strictEqual(healthDisconnected.status, 200);

      const readyDisconnected = await requestHttp(appPort, "/api/ready");
      assert.strictEqual(readyDisconnected.status, 503);
      assert.strictEqual(readyDisconnected.json?.code, "DATABASE_UNAVAILABLE");

      // Connected state: connect to isolated test DB -> /api/ready returns 200
      await connectDB(TEST_MONGO_URI);
      await mongoose.connection.dropDatabase();

      const readyConnected = await requestHttp(appPort, "/api/ready");
      assert.strictEqual(readyConnected.status, 200);
      assert.strictEqual(readyConnected.json?.status, "ready");
      assert.strictEqual(readyConnected.json?.database, "connected");

      // Protected route works when connected, fails closed 503 when disconnected
      const u = await User.create({
        fullName: "SEC07 User",
        email: "sec07.user@example.com",
        password: await bcrypt.hash("TestPass123", 10),
        authProvider: "local",
        emailVerified: true,
        registrationOtpPending: false,
      });
      const login = await requestHttp(appPort, "/api/auth/login", {
        method: "POST",
        bodyStr: JSON.stringify({
          email: "sec07.user@example.com",
          password: "TestPass123",
        }),
      });
      assert.strictEqual(login.status, 200);
      const token = login.json.token;

      const meConnected = await requestHttp(appPort, "/api/users/me", { token });
      assert.strictEqual(meConnected.status, 200);
      assert.strictEqual(String(meConnected.json.user._id), String(u._id));

      await mongoose.connection.dropDatabase();
      await disconnectDB();

      const meDisconnected = await requestHttp(appPort, "/api/users/me", { token });
      assert.strictEqual(meDisconnected.status, 503);
      assert.strictEqual(meDisconnected.json?.code, "SERVICE_UNAVAILABLE");

      // startServer fails fast before listening if config invalid
      let dbConnectAttempted = false;
      console.log = () => {};
      console.warn = () => {};
      try {
        await assert.rejects(
          () =>
            startServer({
              env: { NODE_ENV: "production", MONGO_URI: "", JWT_SECRET: "" },
              dbConnector: async () => {
                dbConnectAttempted = true;
              },
            }),
          (err) => err.code === "INVALID_STARTUP_CONFIG"
        );
        assert.strictEqual(dbConnectAttempted, false);

        // startServer + shutdownServer lifecycle works cleanly on ephemeral port
        let schedulerStarted = false;
        const srv = await startServer({
          env: buildValidProdEnv({
            MONGO_URI: TEST_MONGO_URI,
          }),
          listenPort: 0,
          listenHost: "127.0.0.1",
          schedulerStarter: () => {
            schedulerStarted = true;
          },
        });
        assert.strictEqual(schedulerStarted, true);
        assert.ok(srv.address().port > 0);

        const liveReady = await requestHttp(srv.address().port, "/api/ready");
        assert.strictEqual(liveReady.status, 200);

        let exitCodeSeen = null;
        await shutdownServer({
          signal: "TEST_SHUTDOWN",
          exitCode: 0,
          exitFn: (code) => {
            exitCodeSeen = code;
          },
        });
        assert.strictEqual(exitCodeSeen, 0);
        assert.strictEqual(mongoose.connection.readyState, 0);
      } finally {
        console.log = originalConsoleLog;
        console.warn = originalConsoleWarn;
      }
    });

    await test("21. Process handlers: unhandledRejection triggers single graceful shutdown with non-zero exit code and preserves SIGINT/SIGTERM/uncaughtException", async () => {
      // A. Real shutdownServer wired through registerProcessHandlers on an isolated EventEmitter
      console.log = () => {};
      console.warn = () => {};
      try {
        await startServer({
          env: buildValidProdEnv({ MONGO_URI: TEST_MONGO_URI }),
          listenPort: 0,
          listenHost: "127.0.0.1",
          dbConnector: connectDB,
          schedulerStarter: () => {},
        });
      } finally {
        console.log = originalConsoleLog;
        console.warn = originalConsoleWarn;
      }
      assert.strictEqual(mongoose.connection.readyState, 1);

      const mockProcess = new EventEmitter();
      const exitCodes = [];
      const logMessages = [];
      const errorMessages = [];
      const testLogger = {
        log: (...args) => logMessages.push(args.join(" ")),
        error: (...args) => errorMessages.push(args.join(" ")),
      };
      let resolveFirstExit;
      const firstExitDone = new Promise((resolve) => {
        resolveFirstExit = resolve;
      });

      registerProcessHandlers({
        targetProcess: mockProcess,
        shutdownFn: shutdownServer,
        exitFn: (code) => {
          exitCodes.push(code);
          resolveFirstExit();
        },
        logger: testLogger,
      });

      // Emit unhandledRejection containing a sensitive-looking URI/token + follow-up duplicate events
      mockProcess.emit(
        "unhandledRejection",
        new Error("Async crash mongodb+srv://admin:SuperSecret@cluster0.mongodb.net/db")
      );
      mockProcess.emit("unhandledRejection", new Error("Second rejection during shutdown"));
      mockProcess.emit("SIGTERM");
      mockProcess.emit("uncaughtException", new Error("Concurrent uncaughtException"));

      await firstExitDone;
      await new Promise((resolve) => setImmediate(resolve));

      assert.deepStrictEqual(exitCodes, [1]);
      assert.strictEqual(mongoose.connection.readyState, 0);
      assert.strictEqual(
        logMessages.filter((line) => line.includes("Shutdown initiated")).length,
        1,
        "Duplicate shutdowns must be prevented"
      );
      assert.ok(
        errorMessages.some(
          (line) =>
            line.includes("[Server] Unhandled Promise Rejection:") &&
            !line.includes("SuperSecret")
        ),
        "unhandledRejection must log redacted error"
      );

      // B. Verify SIGINT, SIGTERM and uncaughtException preserve expected signals & exit codes
      for (const [eventName, expectedExitCode, payload] of [
        ["SIGINT", 0, undefined],
        ["SIGTERM", 0, undefined],
        ["uncaughtException", 1, new Error("Boom")],
      ]) {
        const proc = new EventEmitter();
        const calls = [];
        registerProcessHandlers({
          targetProcess: proc,
          shutdownFn: async ({ signal, exitCode }) => {
            calls.push({ signal, exitCode });
          },
          exitFn: () => {},
          logger: { log() {}, error() {} },
        });
        proc.emit(eventName, payload);
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepStrictEqual(calls, [{ signal: eventName, exitCode: expectedExitCode }]);
      }
    });

    await test("22. Controller unexpected error forwarding & mail-delivery log redaction preserve safe contracts", async () => {
      process.env.NODE_ENV = "production";
      await connectDB(TEST_MONGO_URI);
      await mongoose.connection.dropDatabase();
      authRoutes._rateLimitersForTesting.resetAll();

      const loggedErrors = [];
      console.error = (...args) => loggedErrors.push(args.join(" "));

      // A. sanitizeErrorForLog strips SMTP URLs, passwords, tokens, and multi-line provider dumps
      const sanitized = sanitizeErrorForLog(
        Object.assign(
          new Error(
            "535 Auth failed smtps://mailer:TopSecretPass99@smtp.example.com?token=abc123 password=SecretField\nMULTI_LINE_PROVIDER_DUMP"
          ),
          { code: "EAUTH" }
        )
      );
      assert.ok(sanitized.includes("EAUTH"));
      assert.ok(!sanitized.includes("TopSecretPass99"));
      assert.ok(!sanitized.includes("abc123"));
      assert.ok(!sanitized.includes("SecretField"));
      assert.ok(!sanitized.includes("MULTI_LINE_PROVIDER_DUMP"));

      // B. Contact & Auth mail failures keep 502 contract and redact SMTP error logs
      emailService.setTransporterForTesting({
        async sendMail() {
          const err = new Error(
            "Invalid login smtps://brevo:SmtpSecretValue42@smtp-relay.brevo.com\n535 Authentication failed"
          );
          err.code = "EAUTH";
          throw err;
        },
      });

      const prevContactTo = process.env.CONTACT_TO_EMAIL;
      process.env.CONTACT_TO_EMAIL = "support@claimit.example";
      const origFindOne = User.findOne;
      try {
        const contactRes = await requestHttp(appPort, "/api/contact", {
          method: "POST",
          bodyStr: JSON.stringify({
            name: "SEC07 Tester",
            email: "tester@example.com",
            topic: "Bug report",
            message: "Testing mail failure redaction without leaking credentials.",
          }),
        });
        assert.strictEqual(contactRes.status, 502);
        assert.ok(!contactRes.raw.includes("SmtpSecretValue42"));

        await User.create({
          fullName: "SEC07 MailUser",
          email: "sec07.mail@example.com",
          password: await bcrypt.hash("StrongPass123", 10),
          authProvider: "local",
          emailVerified: true,
          registrationOtpPending: false,
        });
        const forgotRes = await requestHttp(appPort, "/api/auth/forgot-password", {
          method: "POST",
          bodyStr: JSON.stringify({ email: "sec07.mail@example.com" }),
        });
        // N-08: /auth/forgot-password returns uniform 200 even on SMTP failure (while logging redacted error)
        assert.strictEqual(forgotRes.status, 200);
        assert.ok(!forgotRes.raw.includes("SmtpSecretValue42"));

        // C. Unexpected controller error forwards to centralized errorHandler with errorId & masked message
        User.findOne = () => {
          throw new Error(
            "Unexpected DB crash mongodb+srv://admin:HiddenDbPass@cluster.example/db C:\\private\\key.pem"
          );
        };
        const loginBoom = await requestHttp(appPort, "/api/auth/login", {
          method: "POST",
          bodyStr: JSON.stringify({
            email: "sec07.mail@example.com",
            password: "StrongPass123",
          }),
        });
        assert.strictEqual(loginBoom.status, 500);
        assert.strictEqual(loginBoom.json?.code, "INTERNAL_SERVER_ERROR");
        assert.strictEqual(loginBoom.json?.message, GENERIC_SERVER_ERROR_MESSAGE);
        assert.ok(typeof loginBoom.json?.errorId === "string" && loginBoom.json.errorId.length >= 16);
        assert.ok(!loginBoom.raw.includes("HiddenDbPass"));
        assert.ok(!loginBoom.raw.includes("private\\key.pem"));

        // D. forwardUnexpectedError works cleanly even when `next` is omitted (unit call safety)
        let capturedStatus = null;
        let capturedPayload = null;
        forwardUnexpectedError(
          new Error("Unit error mongodb://u:UnitSecret@localhost/db"),
          { method: "GET", originalUrl: "/unit" },
          {
            headersSent: false,
            status(code) {
              capturedStatus = code;
              return this;
            },
            json(payload) {
              capturedPayload = payload;
              return this;
            },
          }
        );
        assert.strictEqual(capturedStatus, 500);
        assert.strictEqual(capturedPayload?.code, "INTERNAL_SERVER_ERROR");

        const combinedErrLogs = loggedErrors.join("\n");
        assert.ok(!combinedErrLogs.includes("SmtpSecretValue42"));
        assert.ok(!combinedErrLogs.includes("HiddenDbPass"));
        assert.ok(!combinedErrLogs.includes("UnitSecret"));
      } finally {
        User.findOne = origFindOne;
        if (prevContactTo === undefined) delete process.env.CONTACT_TO_EMAIL;
        else process.env.CONTACT_TO_EMAIL = prevContactTo;
        emailService.resetTransporter();
        authRoutes._rateLimitersForTesting.resetAll();
        console.error = originalConsoleError;
        await mongoose.connection.dropDatabase();
        await disconnectDB();
      }
    });

    await test("23. Startup validation runs BEFORE app/proxy loading and aborts child server cleanly on invalid TRUST_PROXY/config", async () => {
      let appLoaded = false;
      let dbAttempted = false;
      console.warn = () => {};
      try {
        await assert.rejects(
          () =>
            startServer({
              env: buildValidProdEnv({ TRUST_PROXY: "true", MONGO_URI: "" }),
              appLoader: () => {
                appLoaded = true;
                return app;
              },
              dbConnector: async () => {
                dbAttempted = true;
              },
            }),
          (err) =>
            err.code === "INVALID_STARTUP_CONFIG" &&
            Array.isArray(err.validationErrors) &&
            err.validationErrors.some((msg) => /MONGO_URI/i.test(msg)) &&
            err.validationErrors.some((msg) => /TRUST_PROXY/i.test(msg))
        );
      } finally {
        console.warn = originalConsoleWarn;
      }
      assert.strictEqual(appLoaded, false, "app.js must not load before startup config validation");
      assert.strictEqual(dbAttempted, false, "DB must not connect before startup config validation");

      // Spawn real `node src/server.js` subprocess inside an empty temp dir so real back/.env on disk cannot leak into this test
      const serverPath = path.resolve(__dirname, "../server.js");
      const isolatedSpawnDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "claimit-sec07-spawn-")
      );
      try {
        const procRes = spawnSync(process.execPath, [serverPath], {
          cwd: isolatedSpawnDir,
          env: {
            PATH: process.env.PATH,
            SystemRoot: process.env.SystemRoot,
            NODE_ENV: "production",
            TRUST_PROXY: "true",
            MONGO_URI: "",
            JWT_SECRET: "super_secret_leaked_value_test",
            OTP_HASH_SECRET: "prod_super_strong_otp_hmac_secret_over_32_characters_02",
            CLIENT_URL: "https://claimit.example",
          },
          encoding: "utf8",
          timeout: 10000,
        });
        assert.notStrictEqual(procRes.status, 0);
        const output = `${procRes.stdout || ""}\n${procRes.stderr || ""}`;
        assert.ok(output.includes("[Server] Startup aborted:"));
        assert.ok(output.includes("MONGO_URI"));
        assert.ok(output.includes("TRUST_PROXY"));
        assert.ok(!output.includes("super_secret_leaked_value_test"));
      } finally {
        fs.rmSync(isolatedSpawnDir, { recursive: true, force: true });
      }
    });

    await test("24. Centralized production logging enforces single-line truncated redacted logs while preserving dev stack traces", () => {
      const prevSmtpPass = process.env.SMTP_PASS;
      process.env.SMTP_PASS = "SmtpRuntimePass999";
      const capturedProd = [];
      const capturedDev = [];

      const multilineErr = Object.assign(
        new Error(
          `SMTP error smtps://user:UrlPass777@mail.example.com?token=resetTok888&otp=654321 SmtpRuntimePass999 ${"Z".repeat(350)}\nSECOND_LINE_PROVIDER_DETAIL\nTHIRD_LINE_RAW_RESPONSE`
        ),
        { name: "SmtpDeliveryError", code: "EAUTH" }
      );
      multilineErr.stack =
        `SmtpDeliveryError: SMTP error smtps://user:UrlPass777@mail.example.com?token=resetTok888 SmtpRuntimePass999\n` +
        `    at sendMail (E:\\ClaimIt AG\\back\\src\\services\\email.service.js:133:11)`;

      const fakeReq = {
        method: "post",
        originalUrl: "/api/auth/forgot-password?token=queryLeak123",
        requestId: "req-log-test-001",
      };

      const makeMockRes = () => {
        let statusCode = null;
        let jsonBody = null;
        return {
          headersSent: false,
          status(code) {
            statusCode = code;
            return this;
          },
          json(body) {
            jsonBody = body;
            return this;
          },
          getStatus: () => statusCode,
          getBody: () => jsonBody,
        };
      };

      try {
        // Production: strictly single-line, redacted, truncated <= 300 chars, keeps metadata
        process.env.NODE_ENV = "production";
        console.error = (...args) => capturedProd.push(args.join(" "));
        const prodRes = makeMockRes();
        errorHandler(multilineErr, fakeReq, prodRes, () => {});

        assert.strictEqual(prodRes.getStatus(), 500);
        assert.strictEqual(prodRes.getBody()?.code, "INTERNAL_SERVER_ERROR");
        assert.strictEqual(prodRes.getBody()?.message, GENERIC_SERVER_ERROR_MESSAGE);
        assert.strictEqual(prodRes.getBody()?.errorId, "req-log-test-001");

        assert.strictEqual(capturedProd.length, 1);
        const prodLine = capturedProd[0];
        assert.ok(!prodLine.includes("\n") && !prodLine.includes("\r"), "Production log must be single-line");
        assert.ok(!prodLine.includes("SECOND_LINE_PROVIDER_DETAIL"));
        assert.ok(!prodLine.includes("THIRD_LINE_RAW_RESPONSE"));
        assert.ok(!prodLine.includes("UrlPass777"));
        assert.ok(!prodLine.includes("resetTok888"));
        assert.ok(!prodLine.includes("654321"));
        assert.ok(!prodLine.includes("SmtpRuntimePass999"));
        assert.ok(!prodLine.includes("queryLeak123"));
        assert.ok(prodLine.includes("errorId=req-log-test-001"));
        assert.ok(prodLine.includes("status=500"));
        assert.ok(prodLine.includes("method=POST"));
        assert.ok(prodLine.includes("path=/api/auth/forgot-password"));
        assert.ok(prodLine.includes("name=SmtpDeliveryError"));
        assert.ok(prodLine.includes("code=EAUTH"));
        const msgPart = prodLine.split(" message=")[1] || "";
        assert.ok(msgPart.length <= 300, `Expected truncated message <= 300 chars, got ${msgPart.length}`);

        // Development: keeps multiline stack for debugging while redacting secrets
        process.env.NODE_ENV = "development";
        console.error = (...args) => capturedDev.push(args.join(" "));
        const devRes = makeMockRes();
        errorHandler(multilineErr, fakeReq, devRes, () => {});

        assert.strictEqual(devRes.getStatus(), 500);
        assert.strictEqual(capturedDev.length, 1);
        const devLog = capturedDev[0];
        assert.ok(devLog.includes("errorId=req-log-test-001"));
        assert.ok(devLog.includes("at sendMail"), "Development log should preserve stack frames");
        assert.ok(!devLog.includes("UrlPass777"));
        assert.ok(!devLog.includes("resetTok888"));
        assert.ok(!devLog.includes("SmtpRuntimePass999"));

        // Error name and code sanitize secrets, CR/LF/control-char injection, and length bounds
        process.env.NODE_ENV = "production";
        const capturedMeta = [];
        console.error = (...args) => capturedMeta.push(args.join(" "));
        const maliciousMetaErr = Object.assign(new Error("Meta sanitization check"), {
          name: `CustomName_${process.env.SMTP_PASS}_SmtpSecret\r\nFAKE_LOG_LINE\u001b[31m${"N".repeat(100)}`,
          code: `ERR_${process.env.SMTP_PASS}_smtps://u:CodePass11@h\nINJECTED_CODE\u0007${"C".repeat(80)}`,
        });
        const metaRes = makeMockRes();
        errorHandler(maliciousMetaErr, fakeReq, metaRes, () => {});
        assert.strictEqual(metaRes.getStatus(), 500);
        assert.strictEqual(capturedMeta.length, 1);
        const metaLine = capturedMeta[0];
        assert.ok(!/[\u0000-\u001F\u007F]/.test(metaLine), "Log line must contain no control chars");
        assert.ok(!metaLine.includes("SmtpRuntimePass999"));
        assert.ok(!metaLine.includes("CodePass11"));
        assert.ok(!metaLine.includes("FAKE_LOG_LINE"));
        assert.ok(!metaLine.includes("INJECTED_CODE"));
        const nameMatch = metaLine.match(/\bname=([^\s]+)/);
        const codeMatch = metaLine.match(/\bcode=([^\s]+)/);
        assert.ok(nameMatch && nameMatch[1].length <= 80, "Error name must be bounded to 80 chars");
        assert.ok(codeMatch && codeMatch[1].length <= 64, "Error code must be bounded to 64 chars");
        assert.ok(nameMatch[1].includes("[REDACTED_SECRET]"));
        assert.ok(codeMatch[1].includes("[REDACTED_SECRET]"));
      } finally {
        console.error = originalConsoleError;
        if (prevSmtpPass === undefined) delete process.env.SMTP_PASS;
        else process.env.SMTP_PASS = prevSmtpPass;
      }
    });

    await test("25. dotenv loads reorganized .env variables (Google/SMTP/Gemini/tx/pool/timeouts/CSP) with zero warnings when configured", () => {
      const dotenvDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "claimit-sec07-dotenv-")
      );
      const envConfigPath = path.resolve(__dirname, "../config/env.config.js");
      const dotenvPath = require.resolve("dotenv");

      try {
        fs.writeFileSync(
          path.join(dotenvDir, ".env"),
          [
            "NODE_ENV=production",
            "HOST=0.0.0.0",
            "PORT=5000",
            "MONGO_URI=mongodb+srv://dummyuser:dummypass@cluster0.example.mongodb.net/claimit_prod",
            "MONGO_MAX_POOL_SIZE=20",
            "MONGO_MIN_POOL_SIZE=2",
            "REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true",
            "JWT_SECRET=dummy_sec07_dotenv_jwt_secret_over_32_characters_01",
            "OTP_HASH_SECRET=dummy_sec07_dotenv_otp_secret_over_32_characters_02",
            "TRUST_PROXY=loopback,uniquelocal",
            "CLIENT_URL=https://app.claimit.example",
            "ALLOWED_ORIGINS=https://www.claimit.example",
            "CSP_REPORT_ONLY=false",
            "CSP_CONNECT_SOURCES=https://api.claimit.example",
            "GOOGLE_CLIENT_ID=1234567890-dummyclient.apps.googleusercontent.com",
            "GMAIL_SENDER_EMAIL=claimit.india@gmail.com",
            "GMAIL_CLIENT_ID=9876543210-dummygmail.apps.googleusercontent.com",
            "GMAIL_CLIENT_SECRET=dummy_gmail_secret_value",
            "GMAIL_REFRESH_TOKEN=1//dummy_gmail_refresh_token_value",
            "EMAIL_TIMEOUT_MS=10000",
            "EMAIL_FROM=claimit.india@gmail.com",
            "EMAIL_FROM_NAME=ClaimIt",
            "CONTACT_TO_EMAIL=claimit.india@gmail.com",
            "AI_ENABLED=true",
            "AI_PROVIDER=gemini",
            "GEMINI_API_KEY=dummy_gemini_test_key_sec07",
            "GEMINI_MODEL=gemini-2.5-flash",
            "AI_REQUEST_TIMEOUT_MS=15000",
            "AI_RATE_LIMIT_MAX=12",
            "AI_RATE_LIMIT_WINDOW_MS=60000",
            "AI_DAILY_RATE_LIMIT_MAX=100",
            "AI_DAILY_RATE_LIMIT_WINDOW_MS=86400000",
            "SCHEDULER_TIMEZONE=Asia/Kolkata",
          ].join("\n"),
          "utf8"
        );

        const script = [
          `require(${JSON.stringify(dotenvPath)}).config({ quiet: true });`,
          `const { assertValidStartupConfig } = require(${JSON.stringify(envConfigPath)});`,
          "const warnings = [];",
          "const res = assertValidStartupConfig({ logger: { warn: (m) => warnings.push(m) } });",
          "console.log(JSON.stringify({ valid: res.valid, warnings, summary: res.summary }));",
        ].join(" ");

        const child = spawnSync(process.execPath, ["-e", script], {
          cwd: dotenvDir,
          env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
          encoding: "utf8",
          timeout: 10000,
        });
        assert.strictEqual(child.status, 0, child.stderr || child.stdout);
        const parsed = JSON.parse(child.stdout.trim().split(/\r?\n/).pop());
        assert.strictEqual(parsed.valid, true);
        assert.deepStrictEqual(parsed.warnings, []);
        assert.strictEqual(parsed.summary.googleOAuthConfigured, true);
        assert.strictEqual(parsed.summary.emailConfigured, true);
        assert.strictEqual(parsed.summary.aiConfigured, true);
      } finally {
        fs.rmSync(dotenvDir, { recursive: true, force: true });
      }
    });
  } finally {
    console.error = originalConsoleError;
    console.warn = originalConsoleWarn;
    console.log = originalConsoleLog;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    for (const key of ENV_KEYS_TO_ISOLATE) {
      if (savedIsolatedEnv.has(key)) {
        process.env[key] = savedIsolatedEnv.get(key);
      } else {
        delete process.env[key];
      }
    }

    await new Promise((r) => harnessServer.close(r));
    await new Promise((r) => appServer.close(r));
    await disconnectDB();
  }

  console.log(`\nSEC-07 Production Error Handling & Startup tests complete: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Fatal SEC-07 test error:", err);
  process.exit(1);
});
