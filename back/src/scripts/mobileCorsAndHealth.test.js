/**
 * mobileCorsAndHealth.test.js
 *
 * Verifies ClaimIt backend CORS allowlist logic (desktop, mobile LAN dev,
 * production domains), OPTIONS preflight handling, blocked-origin 403 JSON
 * responses, and GET /api/health endpoint.
 *
 * Run: node src/scripts/mobileCorsAndHealth.test.js (from back/)
 */

const assert = require("assert");
const http = require("http");
const app = require("../app");

const { normalizeOrigin, buildAllowedOrigins, isOriginAllowed } = app._internal;

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓  ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  ✗  ${name}`);
    console.error(`     ${err.message}`);
    failed += 1;
  }
}

function requestHttp(port, path, { method = "GET", headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path,
        method,
        headers,
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => {
          raw += chunk;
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
    req.end();
  });
}

async function run() {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevClientUrl = process.env.CLIENT_URL;
  const prevAllowed = process.env.ALLOWED_ORIGINS;

  process.env.NODE_ENV = "development";
  process.env.CLIENT_URL = "https://claimit.example.com/";
  process.env.ALLOWED_ORIGINS = "https://www.claimit.example.com/, https://staging.claimit.example.com";

  console.log("\n--- Mobile CORS, Preflight & Health Endpoint Tests ---");

  await test("1. normalizeOrigin trims spaces and trailing slashes", () => {
    assert.equal(normalizeOrigin(" https://claimit.in/// "), "https://claimit.in");
  });

  await test("2. buildAllowedOrigins loads CLIENT_URL and ALLOWED_ORIGINS cleanly", () => {
    const allowed = buildAllowedOrigins();
    assert.ok(allowed.has("https://claimit.example.com"));
    assert.ok(allowed.has("https://www.claimit.example.com"));
    assert.ok(allowed.has("https://staging.claimit.example.com"));
    assert.ok(allowed.has("http://localhost:5173"));
    assert.ok(allowed.has("http://127.0.0.1:4173"));
  });

  await test("3. Private LAN origins are allowed in dev and rejected in production unless explicitly listed", () => {
    process.env.NODE_ENV = "development";
    assert.equal(isOriginAllowed("http://192.168.1.42:5173"), true);
    assert.equal(isOriginAllowed("http://10.0.0.8:4173"), true);

    process.env.NODE_ENV = "production";
    assert.equal(isOriginAllowed("http://192.168.1.42:5173"), false);
    assert.equal(isOriginAllowed("https://evil-site.example"), false);
    assert.equal(isOriginAllowed("https://claimit.example.com"), true);
    assert.equal(isOriginAllowed("https://www.claimit.example.com"), true);

    process.env.NODE_ENV = "development";
  });

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();

  try {
    await test("4. GET /api/health responds 200 OK even without Origin header", async () => {
      const res = await requestHttp(port, "/api/health");
      assert.equal(res.status, 200);
      assert.equal(res.data?.success, true);
      assert.equal(res.data?.status, "ok");
      assert.ok(typeof res.data?.timestamp === "string");
    });

    await test("5. OPTIONS preflight /api/auth/login succeeds (204) for configured origin and sets CORS headers", async () => {
      const res = await requestHttp(port, "/api/auth/login", {
        method: "OPTIONS",
        headers: {
          Origin: "https://www.claimit.example.com",
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "Content-Type, Authorization",
        },
      });
      assert.equal(res.status, 204);
      assert.equal(res.headers["access-control-allow-origin"], "https://www.claimit.example.com");
      assert.equal(res.headers["access-control-allow-credentials"], "true");
    });

    await test("6. Unlisted origin is blocked with 403 JSON in production mode", async () => {
      process.env.NODE_ENV = "production";
      const res = await requestHttp(port, "/api/health", {
        headers: { Origin: "https://untrusted-origin.example" },
      });
      assert.equal(res.status, 403);
      assert.equal(res.data?.success, false);
      process.env.NODE_ENV = "development";
    });

    await test("7. Private 172.26.x.x LAN dev origin passes CORS preflight in dev and is blocked in prod", async () => {
      process.env.NODE_ENV = "development";
      assert.equal(isOriginAllowed("http://172.26.83.162:5173"), true);
      assert.equal(isOriginAllowed("http://172.26.83.162:4173"), true);
      assert.equal(isOriginAllowed("http://172.15.83.162:5173"), false);
      assert.equal(isOriginAllowed("http://172.32.83.162:5173"), false);
      assert.equal(isOriginAllowed("http://172.26.83.162:8080"), false);

      const devPreflight = await requestHttp(port, "/api/auth/login", {
        method: "OPTIONS",
        headers: {
          Origin: "http://172.26.83.162:5173",
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "Content-Type, Authorization",
        },
      });
      assert.equal(devPreflight.status, 204);
      assert.equal(
        devPreflight.headers["access-control-allow-origin"],
        "http://172.26.83.162:5173"
      );
      assert.equal(devPreflight.headers["access-control-allow-credentials"], "true");

      process.env.NODE_ENV = "production";
      assert.equal(isOriginAllowed("http://172.26.83.162:5173"), false);
      const prodBlocked = await requestHttp(port, "/api/health", {
        headers: { Origin: "http://172.26.83.162:5173" },
      });
      assert.equal(prodBlocked.status, 403);
      process.env.NODE_ENV = "development";
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevClientUrl === undefined) delete process.env.CLIENT_URL;
    else process.env.CLIENT_URL = prevClientUrl;
    if (prevAllowed === undefined) delete process.env.ALLOWED_ORIGINS;
    else process.env.ALLOWED_ORIGINS = prevAllowed;
  }

  console.log(`\nBackend CORS/Health tests complete: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run();
