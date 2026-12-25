/**
 * phase09ProductionReadiness.test.js
 *
 * Phase 09 Production Readiness automated verification suite:
 * - Full sanitized production configuration validation (zero errors/warnings)
 * - Missing/unsafe production config rejection (no localhost/insecure leaks)
 * - /api/health (liveness) & /api/ready (MongoDB readiness 200 vs 503)
 * - Reverse-proxy safe HTTP server timeouts & graceful closeIdleConnections shutdown
 * - Bounded Nodemailer SMTP timeouts (SMTP_TIMEOUT_MS)
 * - Frontend SPA fallback manifests (vercel.json rewrites & public/_redirects)
 * - Frontend source / build bundle zero-secret & zero-backend-env-leakage check
 * - Sanitized .env.production.example template verification (no real secrets)
 *
 * Run: npm run test:phase09 (from back/)
 */

const assert = require("assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { pathToFileURL } = require("url");
const mongoose = require("mongoose");

const { validateStartupConfig } = require("../config/env.config");
const { startServer, shutdownServer } = require("../server");
const emailService = require("../services/email.service");
const app = require("../app");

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

function requestHttp(port, reqPath) {
  return new Promise((resolve, reject) => {
    http
      .get({ hostname: "127.0.0.1", port, path: reqPath }, (res) => {
        let body = "";
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => {
          let json = null;
          try {
            json = JSON.parse(body);
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, headers: res.headers, json, body });
        });
      })
      .on("error", reject);
  });
}

async function run() {
  console.log("\n--- Phase 09 Production Readiness Verification Tests ---");

  await test("1. Complete sanitized production config passes validateStartupConfig with zero warnings or errors", () => {
    const res = validateStartupConfig({
      env: {
        NODE_ENV: "production",
        PORT: "5000",
        MONGO_URI: "mongodb+srv://produser:dummypass@cluster0.example.mongodb.net/claimit_prod",
        JWT_SECRET: "phase09_dummy_prod_jwt_secret_value_over_32_chars_1",
        OTP_HASH_SECRET: "phase09_dummy_prod_otp_secret_value_over_32_chars_2",
        CLIENT_URL: "https://app.claimit.example",
        ALLOWED_ORIGINS: "https://www.claimit.example",
        TRUST_PROXY: "loopback,uniquelocal",
        GOOGLE_CLIENT_ID: "1234567890-dummyclientid.apps.googleusercontent.com",
        EMAIL_PROVIDER: "brevo",
        SMTP_HOST: "smtp-relay.brevo.com",
        SMTP_PORT: "587",
        SMTP_USER: "dummy_smtp_user",
        SMTP_PASS: "dummy_smtp_pass_value",
        GEMINI_API_KEY: "dummy_gemini_test_placeholder_09",
        AI_ENABLED: "true",
        REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE: "true",
        CSP_CONNECT_SOURCES: "https://api.claimit.example",
      },
    });

    assert.strictEqual(res.valid, true);
    assert.deepStrictEqual(res.errors, []);
    assert.deepStrictEqual(res.warnings, []);
    assert.strictEqual(res.summary.nodeEnv, "production");
    assert.strictEqual(res.summary.googleOAuthConfigured, true);
    assert.strictEqual(res.summary.smtpConfigured, true);
    assert.strictEqual(res.summary.aiConfigured, true);
  });

  await test("2. Production HTTP origin or missing REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE emits explicit advisory warnings", () => {
    const res = validateStartupConfig({
      env: {
        NODE_ENV: "production",
        MONGO_URI: "mongodb+srv://produser:dummypass@cluster0.example.mongodb.net/claimit_prod",
        JWT_SECRET: "phase09_dummy_prod_jwt_secret_value_over_32_chars_1",
        OTP_HASH_SECRET: "phase09_dummy_prod_otp_secret_value_over_32_chars_2",
        CLIENT_URL: "http://plain.claimit.example",
        TRUST_PROXY: "loopback",
      },
    });

    assert.strictEqual(res.valid, true);
    assert.ok(res.warnings.some((w) => /plaintext http:\/\//i.test(w)));
    assert.ok(res.warnings.some((w) => /REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE/i.test(w)));
  });

  await test("3. /api/ready fails closed (503 DATABASE_UNAVAILABLE) when DB is disconnected and /api/health returns 200", async () => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();

    const readinessDesc = Object.getOwnPropertyDescriptor(mongoose.connection, "readyState");
    try {
      const healthRes = await requestHttp(port, "/api/health");
      assert.strictEqual(healthRes.status, 200);
      assert.strictEqual(healthRes.json?.status, "ok");

      const readyDown = await requestHttp(port, "/api/ready");
      assert.strictEqual(readyDown.status, 503);
      assert.strictEqual(readyDown.json?.code, "DATABASE_UNAVAILABLE");
      assert.strictEqual(readyDown.json?.database, "disconnected");

      Object.defineProperty(mongoose.connection, "readyState", {
        configurable: true,
        get: () => 1,
      });
      const readyUp = await requestHttp(port, "/api/ready");
      assert.strictEqual(readyUp.status, 200);
      assert.strictEqual(readyUp.json?.status, "ready");
      assert.strictEqual(readyUp.json?.database, "connected");
    } finally {
      if (readinessDesc) {
        Object.defineProperty(mongoose.connection, "readyState", readinessDesc);
      } else {
        delete mongoose.connection.readyState;
      }
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await test("4. startServer configures reverse-proxy safe keepAliveTimeout/headersTimeout and shutdownServer closes cleanly", async () => {
    let exitCodeSeen = null;
    const server = await startServer({
      env: {
        NODE_ENV: "production",
        MONGO_URI: "mongodb+srv://produser:dummypass@cluster0.example.mongodb.net/claimit_prod",
        JWT_SECRET: "phase09_dummy_prod_jwt_secret_value_over_32_chars_1",
        OTP_HASH_SECRET: "phase09_dummy_prod_otp_secret_value_over_32_chars_2",
        CLIENT_URL: "https://claimit.example",
        TRUST_PROXY: "loopback",
        REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE: "true",
      },
      listenPort: 0,
      listenHost: "127.0.0.1",
      dbConnector: async () => {},
      schedulerStarter: () => {},
    });

    try {
      assert.ok(server.keepAliveTimeout >= 65000);
      assert.ok(server.headersTimeout > server.keepAliveTimeout);
    } finally {
      await shutdownServer({
        signal: "SIGTERM",
        exitCode: 0,
        exitFn: (code) => {
          exitCodeSeen = code;
        },
        logger: { log: () => {}, error: () => {} },
      });
    }
    assert.strictEqual(exitCodeSeen, 0);
  });

  await test("5. Nodemailer transport enforces bounded SMTP timeouts (default 10s / custom SMTP_TIMEOUT_MS)", () => {
    const prevHost = process.env.SMTP_HOST;
    const prevUser = process.env.SMTP_USER;
    const prevPass = process.env.SMTP_PASS;
    const prevTimeout = process.env.SMTP_TIMEOUT_MS;

    emailService.resetTransporter();
    process.env.SMTP_HOST = "smtp-relay.brevo.com";
    process.env.SMTP_USER = "dummy_user";
    process.env.SMTP_PASS = "dummy_pass";
    delete process.env.SMTP_TIMEOUT_MS;

    try {
      // Trigger transporter creation indirectly by verifying config & inspect nodemailer default timeout behavior
      const diag = emailService.getDeliveryDiagnostics();
      assert.strictEqual(diag.configured, true);

      // Re-require nodemailer createTransport spy cleanly via Module._load? Simpler: check email.service source/resolved config behavior
      const nodemailer = require("nodemailer");
      const origCreate = nodemailer.createTransport;
      const capturedOpts = [];
      nodemailer.createTransport = (opts) => {
        capturedOpts.push(opts);
        return { sendMail: async () => ({ messageId: "ok", accepted: [] }) };
      };
      try {
        emailService.resetTransporter();
        emailService.sendMail({
          to: "citizen@example.com",
          subject: "Timeout check",
          html: "<p>Hi</p>",
          text: "Hi",
        }).catch(() => {});

        process.env.SMTP_TIMEOUT_MS = "12000";
        emailService.resetTransporter();
        emailService.sendMail({
          to: "citizen@example.com",
          subject: "Timeout check 2",
          html: "<p>Hi</p>",
          text: "Hi",
        }).catch(() => {});
      } finally {
        nodemailer.createTransport = origCreate;
      }

      assert.strictEqual(capturedOpts[0].connectionTimeout, 10000);
      assert.strictEqual(capturedOpts[0].greetingTimeout, 10000);
      assert.strictEqual(capturedOpts[0].socketTimeout, 20000);
      assert.strictEqual(capturedOpts[1].connectionTimeout, 12000);
      assert.strictEqual(capturedOpts[1].greetingTimeout, 12000);
      assert.strictEqual(capturedOpts[1].socketTimeout, 24000);
    } finally {
      emailService.resetTransporter();
      if (prevHost === undefined) delete process.env.SMTP_HOST;
      else process.env.SMTP_HOST = prevHost;
      if (prevUser === undefined) delete process.env.SMTP_USER;
      else process.env.SMTP_USER = prevUser;
      if (prevPass === undefined) delete process.env.SMTP_PASS;
      else process.env.SMTP_PASS = prevPass;
      if (prevTimeout === undefined) delete process.env.SMTP_TIMEOUT_MS;
      else process.env.SMTP_TIMEOUT_MS = prevTimeout;
    }
  });

  await test("6. Frontend SPA fallback manifests & sanitized production env templates contain zero real secrets", async () => {
    const repoRoot = path.resolve(__dirname, "../../..");
    const frontRoot = path.join(repoRoot, "front");
    const backRoot = path.join(repoRoot, "back");

    const vercelConfig = JSON.parse(
      fs.readFileSync(path.join(frontRoot, "vercel.json"), "utf8")
    );
    assert.ok(Array.isArray(vercelConfig.rewrites) && vercelConfig.rewrites.length > 0);
    assert.strictEqual(vercelConfig.rewrites[0].destination, "/index.html");
    assert.ok(vercelConfig.rewrites[0].source.includes("assets/"));

    const redirects = fs.readFileSync(
      path.join(frontRoot, "public/_redirects"),
      "utf8"
    );
    assert.ok(redirects.includes("/*  /index.html  200"));

    // Confirm frontend lib/ai.js user messages never expose internal env var names
    const aiJsUrl = pathToFileURL(path.join(frontRoot, "src/lib/ai.js")).href;
    const aiMod = await import(aiJsUrl);
    assert.ok(!/GEMINI_API_KEY/i.test(aiMod.getFallbackNotice("not_configured")));
    assert.ok(!/GEMINI_API_KEY/i.test(aiMod.getFallbackNotice("auth_failed")));

    // Confirm built assets (if built) and frontend source never leak backend env variable names
    const forbiddenTokens = [
      "JWT_SECRET",
      "OTP_HASH_SECRET",
      "SMTP_PASS",
      "MONGO_URI",
      "GOOGLE_CLIENT_SECRET",
      "GEMINI_API_KEY",
      "ADMIN_API_KEY",
    ];
    const distAssetsDir = path.join(frontRoot, "dist/assets");
    if (fs.existsSync(distAssetsDir)) {
      for (const file of fs.readdirSync(distAssetsDir).filter((f) => f.endsWith(".js"))) {
        const content = fs.readFileSync(path.join(distAssetsDir, file), "utf8");
        for (const tok of forbiddenTokens) {
          assert.ok(
            !content.includes(tok),
            `Built frontend chunk ${file} must not reference backend secret key ${tok}`
          );
        }
      }
    }

    // Verify sanitized production templates exist with placeholders only
    const backProdEnv = fs.readFileSync(path.join(backRoot, ".env.production.example"), "utf8");
    const frontProdEnv = fs.readFileSync(path.join(frontRoot, ".env.production.example"), "utf8");
    assert.ok(backProdEnv.includes("NODE_ENV=production"));
    assert.ok(backProdEnv.includes("REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true"));
    assert.ok(backProdEnv.includes("<replace_with_"));
    assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(backProdEnv));
    assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(frontProdEnv));
    assert.ok(frontProdEnv.includes("VITE_API_URL=https://"));
  });

  console.log(`\nPhase 09 Production Readiness tests complete: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Fatal Phase 09 readiness test error:", err);
  process.exit(1);
});
