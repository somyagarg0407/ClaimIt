/**
 * securityHeadersAndCsp.test.js
 *
 * Automated tests for SEC-05: Security Headers & Content Security Policy (CSP).
 * Covers:
 * - Required security headers across normal API, auth, error, CORS-blocked, and 404 routes
 * - Absence of duplicate/conflicting headers via rawHeaders inspection
 * - Absence of deprecated/unnecessary headers (X-Powered-By, X-XSS-Protection, COEP)
 * - HSTS gated strictly on trusted HTTPS (no HSTS on HTTP/untrusted proxy; no includeSubDomains/preload)
 * - Strict CSP directive parsing & origin allowlist validation (production vs development)
 * - Verification that dev-only allowances ('unsafe-inline' script-src, ws://, localhost) never leak to prod
 * - Report-Only mode toggle & CSP_CONNECT_SOURCES validation
 * - Frontend index.html inline-script removal & vercel.json/_headers parity checks
 *
 * Run: node src/scripts/securityHeadersAndCsp.test.js (from back/)
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const http = require("http");
const { pathToFileURL } = require("url");
const app = require("../app");
const {
  parseExtraConnectOrigins,
  buildCspDirectives,
} = require("../config/securityHeaders.config");
const { validateStartupConfig } = require("../config/env.config");

const { configureTrustProxy } = app._internal;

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

function parseCspHeader(cspHeaderValue) {
  assert.ok(
    typeof cspHeaderValue === "string" && cspHeaderValue.trim().length > 0,
    "CSP header must be a non-empty string"
  );
  const map = new Map();
  for (const segment of cspHeaderValue.split(";")) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    const directive = parts[0].toLowerCase();
    const values = parts.slice(1);
    assert.ok(!map.has(directive), `Duplicate CSP directive detected: ${directive}`);
    map.set(directive, values);
  }
  return map;
}

function assertNoDuplicateHeaders(rawHeaders) {
  const seen = new Map();
  for (let i = 0; i < rawHeaders.length; i += 2) {
    const name = rawHeaders[i].toLowerCase();
    seen.set(name, (seen.get(name) || 0) + 1);
  }
  for (const [name, count] of seen.entries()) {
    if (name === "set-cookie") continue;
    assert.strictEqual(count, 1, `Duplicate HTTP header emitted: ${name} (${count}x)`);
  }
}

function assertStandardSecurityHeaders(headers, rawHeaders) {
  assertNoDuplicateHeaders(rawHeaders);
  assert.strictEqual(headers["x-powered-by"], undefined);
  assert.strictEqual(headers["x-xss-protection"], undefined);
  assert.strictEqual(headers["x-download-options"], undefined);
  assert.strictEqual(headers["cross-origin-embedder-policy"], undefined);

  assert.strictEqual(headers["x-content-type-options"], "nosniff");
  assert.strictEqual(headers["x-frame-options"], "DENY");
  assert.strictEqual(headers["referrer-policy"], "strict-origin-when-cross-origin");
  assert.strictEqual(headers["x-dns-prefetch-control"], "off");
  assert.strictEqual(headers["cross-origin-resource-policy"], "same-origin");
  assert.strictEqual(headers["cross-origin-opener-policy"], "same-origin-allow-popups");
  assert.strictEqual(
    headers["permissions-policy"],
    "camera=(), microphone=(), geolocation=()"
  );
  assert.strictEqual(headers["origin-agent-cluster"], "?1");
  assert.ok(headers["content-security-policy"], "Expected Content-Security-Policy header");
}

function requestHttp(port, route, { method = "GET", bodyStr, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const reqHeaders = { ...headers };
    if (bodyStr !== undefined) {
      if (!reqHeaders["Content-Type"]) {
        reqHeaders["Content-Type"] = "application/json";
      }
      reqHeaders["Content-Length"] = Buffer.byteLength(bodyStr);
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
            // non-JSON response
          }
          resolve({
            status: res.statusCode,
            headers: res.headers,
            rawHeaders: res.rawHeaders,
            raw,
            json,
          });
        });
      }
    );
    req.on("error", reject);
    if (bodyStr !== undefined) req.write(bodyStr);
    req.end();
  });
}

async function run() {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevReportOnly = process.env.CSP_REPORT_ONLY;
  const prevConnectSources = process.env.CSP_CONNECT_SOURCES;
  const prevClientUrl = process.env.CLIENT_URL;
  const prevTrustProxy = process.env.TRUST_PROXY;

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();

  console.log("\n--- SEC-05 Security Headers & Content Security Policy Tests ---");

  try {
    await test("1. Normal API responses include all required security headers with zero duplicates", async () => {
      process.env.NODE_ENV = "production";
      delete process.env.CSP_REPORT_ONLY;

      const rootRes = await requestHttp(port, "/");
      assert.strictEqual(rootRes.status, 200);
      assertStandardSecurityHeaders(rootRes.headers, rootRes.rawHeaders);

      const healthRes = await requestHttp(port, "/api/health");
      assert.strictEqual(healthRes.status, 200);
      assertStandardSecurityHeaders(healthRes.headers, healthRes.rawHeaders);
    });

    await test("2. Authentication endpoints include full security headers on validation/auth failures", async () => {
      process.env.NODE_ENV = "production";

      const badLogin = await requestHttp(port, "/api/auth/login", {
        method: "POST",
        bodyStr: JSON.stringify({ email: "", password: "" }),
      });
      assert.strictEqual(badLogin.status, 400);
      assertStandardSecurityHeaders(badLogin.headers, badLogin.rawHeaders);

      const unauthLogout = await requestHttp(port, "/api/auth/logout", {
        method: "POST",
      });
      assert.strictEqual(unauthLogout.status, 401);
      assertStandardSecurityHeaders(unauthLogout.headers, unauthLogout.rawHeaders);
    });

    await test("3. Error responses (400 malformed JSON, 403 CORS blocked) and 404 unknown routes include security headers", async () => {
      process.env.NODE_ENV = "production";
      process.env.CLIENT_URL = "https://claimit.example";

      const malformed = await requestHttp(port, "/api/auth/login", {
        method: "POST",
        bodyStr: "{invalid-json",
      });
      assert.strictEqual(malformed.status, 400);
      assert.strictEqual(malformed.json?.code, "INVALID_JSON");
      assertStandardSecurityHeaders(malformed.headers, malformed.rawHeaders);

      const corsBlocked = await requestHttp(port, "/api/health", {
        headers: { Origin: "https://attacker.example" },
      });
      assert.strictEqual(corsBlocked.status, 403);
      assertStandardSecurityHeaders(corsBlocked.headers, corsBlocked.rawHeaders);

      const notFound = await requestHttp(port, "/api/nonexistent-sec05-route");
      assert.strictEqual(notFound.status, 404);
      assertStandardSecurityHeaders(notFound.headers, notFound.rawHeaders);
    });

    await test("4. Production CSP enforces strict directives, forbids unsafe-eval/unsafe-inline scripts, and blocks unapproved origins", async () => {
      process.env.NODE_ENV = "production";
      delete process.env.CSP_CONNECT_SOURCES;

      const res = await requestHttp(port, "/api/health");
      const csp = parseCspHeader(res.headers["content-security-policy"]);

      assert.deepStrictEqual(csp.get("default-src"), ["'self'"]);
      assert.deepStrictEqual(csp.get("object-src"), ["'none'"]);
      assert.deepStrictEqual(csp.get("base-uri"), ["'self'"]);
      assert.deepStrictEqual(csp.get("form-action"), ["'self'"]);
      assert.deepStrictEqual(csp.get("frame-ancestors"), ["'none'"]);
      assert.deepStrictEqual(csp.get("script-src-attr"), ["'none'"]);
      assert.deepStrictEqual(csp.get("img-src"), ["'self'"]);
      assert.deepStrictEqual(csp.get("font-src"), ["'self'", "https://fonts.gstatic.com"]);
      assert.deepStrictEqual(csp.get("frame-src"), ["https://accounts.google.com/gsi/"]);
      assert.deepStrictEqual(csp.get("upgrade-insecure-requests"), []);

      const scriptSrc = csp.get("script-src");
      assert.deepStrictEqual(scriptSrc, ["'self'", "https://accounts.google.com/gsi/client"]);
      assert.ok(!scriptSrc.includes("'unsafe-eval'"));
      assert.ok(!scriptSrc.includes("'unsafe-inline'"));
      assert.ok(!scriptSrc.includes("*"));
      assert.ok(!scriptSrc.includes("https:"));
      assert.ok(!scriptSrc.includes("https://apis.google.com"));

      const connectSrc = csp.get("connect-src");
      assert.deepStrictEqual(connectSrc, ["'self'", "https://accounts.google.com/gsi/"]);
      assert.ok(!connectSrc.includes("*"));
      assert.ok(!connectSrc.includes("https:"));
      assert.ok(!connectSrc.includes("https://generativelanguage.googleapis.com"));
      assert.ok(!connectSrc.some((src) => src.startsWith("ws:") || src.startsWith("http://localhost")));

      const styleSrc = csp.get("style-src");
      assert.ok(styleSrc.includes("'self'"));
      assert.ok(styleSrc.includes("https://fonts.googleapis.com"));
      assert.ok(styleSrc.includes("https://accounts.google.com/gsi/style"));
      assert.ok(!styleSrc.includes("*"));
      assert.ok(!styleSrc.includes("https:"));
    });

    await test("5. Development CSP isolates Vite HMR/dev origins and never leaks them into production", async () => {
      process.env.NODE_ENV = "development";
      const devRes = await requestHttp(port, "/api/health");
      const devCsp = parseCspHeader(devRes.headers["content-security-policy"]);

      assert.ok(devCsp.get("script-src").includes("'unsafe-inline'"));
      assert.ok(!devCsp.get("script-src").includes("'unsafe-eval'"));
      assert.ok(devCsp.get("connect-src").includes("ws://localhost:5173"));
      assert.ok(devCsp.get("connect-src").includes("http://localhost:5000"));
      assert.strictEqual(devCsp.has("upgrade-insecure-requests"), false);

      process.env.NODE_ENV = "production";
      const prodRes = await requestHttp(port, "/api/health");
      const prodCsp = parseCspHeader(prodRes.headers["content-security-policy"]);
      assert.ok(!prodCsp.get("script-src").includes("'unsafe-inline'"));
      assert.ok(!prodCsp.get("connect-src").includes("ws://localhost:5173"));
      assert.ok(!prodCsp.get("connect-src").includes("http://localhost:5000"));
      assert.strictEqual(prodCsp.has("upgrade-insecure-requests"), true);
    });

    await test("6. HSTS is omitted on HTTP and untrusted proxies, and emitted cleanly without includeSubDomains/preload on trusted HTTPS", async () => {
      process.env.NODE_ENV = "production";
      configureTrustProxy(app, false);

      const directHttp = await requestHttp(port, "/api/health");
      assert.strictEqual(directHttp.headers["strict-transport-security"], undefined);

      const spoofedHttps = await requestHttp(port, "/api/health", {
        headers: { "X-Forwarded-Proto": "https" },
      });
      assert.strictEqual(spoofedHttps.headers["strict-transport-security"], undefined);

      configureTrustProxy(app, "loopback");
      const trustedHttps = await requestHttp(port, "/api/health", {
        headers: {
          "X-Forwarded-For": "203.0.113.10",
          "X-Forwarded-Proto": "https",
        },
      });
      assert.strictEqual(trustedHttps.status, 200);
      assert.strictEqual(trustedHttps.headers["strict-transport-security"], "max-age=31536000");
      assert.ok(!/includeSubDomains/i.test(trustedHttps.headers["strict-transport-security"]));
      assert.ok(!/preload/i.test(trustedHttps.headers["strict-transport-security"]));

      configureTrustProxy(app, false);
    });

    await test("7. CSP_REPORT_ONLY and CSP_CONNECT_SOURCES work safely and reject wildcards/insecure protocols", async () => {
      process.env.NODE_ENV = "production";
      process.env.CSP_REPORT_ONLY = "true";
      process.env.CSP_CONNECT_SOURCES =
        "https://api.claimit.in/v1, http://insecure.example, https://*.wildcard.example, javascript:alert(1)";

      const roRes = await requestHttp(port, "/api/health");
      assert.strictEqual(roRes.headers["content-security-policy"], undefined);
      const roCsp = parseCspHeader(roRes.headers["content-security-policy-report-only"]);
      assert.ok(roCsp.get("connect-src").includes("https://api.claimit.in"));
      assert.ok(!roCsp.get("connect-src").includes("http://insecure.example"));
      assert.ok(!roCsp.get("connect-src").some((s) => s.includes("wildcard")));

      assert.deepStrictEqual(
        parseExtraConnectOrigins(
          "https://api.claimit.in/api, https://user:secret@bad.example/api, https://bad.example?token=1, https://bad.example#frag, http://localhost:5000",
          { isProduction: true }
        ),
        ["https://api.claimit.in"]
      );

      const cspWarningCheck = validateStartupConfig({
        env: {
          NODE_ENV: "production",
          MONGO_URI: "mongodb://127.0.0.1:27017/claimit_test_sec05",
          JWT_SECRET: "sec05_strong_jwt_secret_at_least_32_characters",
          OTP_HASH_SECRET: "sec05_strong_otp_secret_at_least_32_characters",
          CLIENT_URL: "https://claimit.example",
          TRUST_PROXY: "loopback",
          CSP_CONNECT_SOURCES: "https://api.claimit.in, http://insecure.example, https://*.wildcard.example",
        },
      });
      assert.strictEqual(cspWarningCheck.valid, true);
      assert.ok(
        cspWarningCheck.warnings.some((w) => /CSP_CONNECT_SOURCES/i.test(w)),
        "Invalid CSP_CONNECT_SOURCES entries should produce a non-blocking startup warning"
      );

      const devDirectives = buildCspDirectives({
        isProduction: false,
        extraConnectSources: "http://192.168.1.50:5000",
      });
      assert.ok(devDirectives.connectSrc.includes("http://192.168.1.50:5000"));

      delete process.env.CSP_REPORT_ONLY;
      delete process.env.CSP_CONNECT_SOURCES;
    });

    await test("8. CORS allowlist behavior remains intact alongside Helmet security headers", async () => {
      process.env.NODE_ENV = "production";
      process.env.CLIENT_URL = "https://claimit.example";

      const preflight = await requestHttp(port, "/api/auth/login", {
        method: "OPTIONS",
        headers: {
          Origin: "https://claimit.example",
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "Content-Type, Authorization",
        },
      });
      assert.strictEqual(preflight.status, 204);
      assert.strictEqual(
        preflight.headers["access-control-allow-origin"],
        "https://claimit.example"
      );
      assert.strictEqual(preflight.headers["access-control-allow-credentials"], "true");
      assertStandardSecurityHeaders(preflight.headers, preflight.rawHeaders);
    });

    await test("9. Frontend index.html has zero inline scripts and static host configs enforce strict production CSP", () => {
      const frontRoot = path.resolve(__dirname, "../../../front");
      const indexHtml = fs.readFileSync(path.join(frontRoot, "index.html"), "utf8");
      const inlineScripts = [...indexHtml.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>/gi)];
      assert.strictEqual(inlineScripts.length, 0, "index.html must not contain inline <script> tags");
      assert.ok(indexHtml.includes('src="/theme-init.js"'));
      assert.ok(fs.existsSync(path.join(frontRoot, "public/theme-init.js")));

      const vercelConfig = JSON.parse(
        fs.readFileSync(path.join(frontRoot, "vercel.json"), "utf8")
      );
      const vercelHeaders = new Map(
        vercelConfig.headers[0].headers.map((h) => [h.key.toLowerCase(), h.value])
      );
      const vercelCsp = parseCspHeader(vercelHeaders.get("content-security-policy"));
      assert.deepStrictEqual(vercelCsp.get("script-src"), [
        "'self'",
        "https://accounts.google.com/gsi/client",
      ]);
      assert.deepStrictEqual(vercelCsp.get("object-src"), ["'none'"]);
      assert.deepStrictEqual(vercelCsp.get("frame-ancestors"), ["'none'"]);
      assert.strictEqual(vercelHeaders.get("x-frame-options"), "DENY");
      assert.strictEqual(vercelHeaders.get("x-content-type-options"), "nosniff");
      assert.strictEqual(
        vercelHeaders.get("cross-origin-opener-policy"),
        "same-origin-allow-popups"
      );

      const netlifyHeaders = fs.readFileSync(
        path.join(frontRoot, "public/_headers"),
        "utf8"
      );
      assert.ok(netlifyHeaders.includes("frame-ancestors 'none'"));
      assert.ok(!netlifyHeaders.includes("'unsafe-eval'"));
    });

    await test("10. Vite config strictly validates HTTPS VITE_API_URL for separate-origin connect-src without wildcards", async () => {
      const viteCfgUrl = pathToFileURL(
        path.resolve(__dirname, "../../../front/vite.config.js")
      ).href;
      const viteMod = await import(viteCfgUrl);

      assert.strictEqual(
        viteMod.extractStrictHttpsOrigin("https://api.claimit.example/api/"),
        "https://api.claimit.example"
      );
      assert.strictEqual(
        viteMod.extractStrictHttpsOrigin("http://localhost:5000/api"),
        null
      );
      assert.strictEqual(
        viteMod.extractStrictHttpsOrigin("https://*.onrender.com/api"),
        null
      );
      assert.strictEqual(
        viteMod.extractStrictHttpsOrigin("https://user:pass@api.claimit.example/api"),
        null
      );
      assert.strictEqual(
        viteMod.extractStrictHttpsOrigin("https://api.claimit.example/api?token=123"),
        null
      );
      assert.strictEqual(
        viteMod.extractStrictHttpsOrigin("https://api.claimit.example/api#hash"),
        null
      );
      assert.strictEqual(viteMod.extractStrictHttpsOrigin("invalid-url"), null);

      const previewCspWithApi = viteMod.buildPreviewCsp("https://api.claimit.example");
      const parsed = parseCspHeader(previewCspWithApi);
      assert.ok(parsed.get("connect-src").includes("https://api.claimit.example"));
      assert.ok(!parsed.get("script-src").includes("'unsafe-inline'"));
      assert.deepStrictEqual(parsed.get("object-src"), ["'none'"]);
      assert.deepStrictEqual(parsed.get("frame-ancestors"), ["'none'"]);

      const resolvedViteConfig = viteMod.default({ mode: "development" });
      assert.ok(Array.isArray(resolvedViteConfig.server.allowedHosts));
      assert.notStrictEqual(resolvedViteConfig.server.allowedHosts, true);
      assert.deepStrictEqual(
        viteMod.parseDevAllowedHosts("demo.trycloudflare.com, *, bad/host, tunnel.ngrok-free.app"),
        ["demo.trycloudflare.com", "tunnel.ngrok-free.app"]
      );
    });

    await test("11. LAN-origin dev/preview CSP allows valid RFC1918 IPs in dev without wildcards or production leakage", async () => {
      const viteCfgUrl = pathToFileURL(
        path.resolve(__dirname, "../../../front/vite.config.js")
      ).href;
      const viteMod = await import(viteCfgUrl);

      assert.strictEqual(viteMod.isPrivateLanIpv4("172.26.83.162"), true);
      assert.strictEqual(viteMod.isPrivateLanIpv4("192.168.1.42"), true);
      assert.strictEqual(viteMod.isPrivateLanIpv4("10.0.0.15"), true);
      assert.strictEqual(viteMod.isPrivateLanIpv4("172.16.0.1"), true);
      assert.strictEqual(viteMod.isPrivateLanIpv4("172.31.255.254"), true);
      assert.strictEqual(viteMod.isPrivateLanIpv4("172.15.0.1"), false);
      assert.strictEqual(viteMod.isPrivateLanIpv4("172.32.0.1"), false);
      assert.strictEqual(viteMod.isPrivateLanIpv4("8.8.8.8"), false);
      assert.strictEqual(viteMod.isPrivateLanIpv4("169.254.169.254"), false);
      assert.strictEqual(viteMod.isPrivateLanIpv4("192.168.1.256"), false);
      assert.strictEqual(viteMod.isPrivateLanIpv4("010.0.0.1"), false);

      const devLanCsp = viteMod.buildDevCsp({
        lanIps: ["172.26.83.162", "8.8.8.8"],
        devPort: 5173,
        apiPort: 5000,
      });
      const devLanDirectives = parseCspHeader(devLanCsp);
      const devConnect = devLanDirectives.get("connect-src");
      assert.ok(devConnect.includes("http://172.26.83.162:5000"));
      assert.ok(devConnect.includes("http://172.26.83.162:5173"));
      assert.ok(devConnect.includes("ws://172.26.83.162:5173"));
      assert.ok(devConnect.includes("http://localhost:5000"));
      assert.ok(devConnect.includes("http://127.0.0.1:5000"));
      assert.ok(!devConnect.some((src) => src.includes("8.8.8.8")));
      assert.ok(!devConnect.includes("*"));
      assert.ok(!devConnect.includes("http:"));
      assert.ok(!devConnect.includes("ws:"));

      assert.strictEqual(
        viteMod.extractDevLocalOrigin("http://172.26.83.162:5000/api"),
        "http://172.26.83.162:5000"
      );
      assert.strictEqual(
        viteMod.extractDevLocalOrigin("http://evil.example:5000/api"),
        null
      );

      // Verify Vite dev & preview plugin dynamically adapts CSP to Host: 172.26.83.162:5173
      // and ignores spoofed public/arbitrary hosts
      const resolvedViteConfig = viteMod.default({ mode: "development" });
      const lanPlugin = resolvedViteConfig.plugins.find(
        (p) => p && p.name === "claimit-sec05-lan-dev-csp"
      );
      assert.ok(lanPlugin, "claimit-sec05-lan-dev-csp plugin should be registered");

      const registeredMiddlewares = [];
      lanPlugin.configureServer({
        config: { server: { port: 5173 }, preview: { port: 4173 } },
        middlewares: { use: (fn) => registeredMiddlewares.push(fn) },
      });
      assert.strictEqual(registeredMiddlewares.length, 1);

      const invokeWithHost = (hostHeader) => {
        const headersOut = {};
        const res = {
          setHeader(name, value) {
            headersOut[String(name).toLowerCase()] = value;
          },
        };
        let nextCalled = false;
        registeredMiddlewares[0](
          { headers: { host: hostHeader } },
          res,
          () => {
            nextCalled = true;
          }
        );
        assert.strictEqual(nextCalled, true);
        // Simulate Vite applying static server.headers afterward
        res.setHeader(
          "Content-Security-Policy",
          resolvedViteConfig.server.headers["Content-Security-Policy"]
        );
        return parseCspHeader(headersOut["content-security-policy"]);
      };

      const lanHostCsp = invokeWithHost("172.26.83.162:5173");
      assert.ok(lanHostCsp.get("connect-src").includes("http://172.26.83.162:5000"));
      assert.ok(lanHostCsp.get("connect-src").includes("http://172.26.83.162:5173"));
      assert.ok(lanHostCsp.get("connect-src").includes("ws://172.26.83.162:5173"));

      const publicHostCsp = invokeWithHost("8.8.8.8:5173");
      assert.ok(!publicHostCsp.get("connect-src").some((s) => s.includes("8.8.8.8")));

      const evilHostCsp = invokeWithHost("attacker.example:5173");
      assert.ok(!evilHostCsp.get("connect-src").some((s) => s.includes("attacker.example")));

      // Verify backend CSP allows RFC1918 LAN origin in development, never in production
      process.env.NODE_ENV = "development";
      const backendDevLanRes = await requestHttp(port, "/api/health", {
        headers: {
          Host: "172.26.83.162:5000",
          Origin: "http://172.26.83.162:5173",
        },
      });
      const backendDevLanCsp = parseCspHeader(backendDevLanRes.headers["content-security-policy"]);
      assert.ok(backendDevLanCsp.get("connect-src").includes("http://172.26.83.162:5000"));
      assert.ok(backendDevLanCsp.get("connect-src").includes("http://172.26.83.162:5173"));
      assert.ok(backendDevLanCsp.get("connect-src").includes("ws://172.26.83.162:5173"));

      process.env.NODE_ENV = "production";
      const backendProdLanRes = await requestHttp(port, "/api/health", {
        headers: {
          Host: "172.26.83.162:5000",
          Origin: "http://172.26.83.162:5173",
        },
      });
      const backendProdLanCsp = parseCspHeader(
        backendProdLanRes.headers["content-security-policy"]
      );
      assert.deepStrictEqual(backendProdLanCsp.get("connect-src"), [
        "'self'",
        "https://accounts.google.com/gsi/",
      ]);
      const directProdDirectives = buildCspDirectives({
        isProduction: true,
        lanIps: ["172.26.83.162", "192.168.1.10"],
      });
      assert.deepStrictEqual(directProdDirectives.connectSrc, [
        "'self'",
        "https://accounts.google.com/gsi/",
      ]);
    });
  } finally {
    configureTrustProxy(app, prevTrustProxy);
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevReportOnly === undefined) delete process.env.CSP_REPORT_ONLY;
    else process.env.CSP_REPORT_ONLY = prevReportOnly;
    if (prevConnectSources === undefined) delete process.env.CSP_CONNECT_SOURCES;
    else process.env.CSP_CONNECT_SOURCES = prevConnectSources;
    if (prevClientUrl === undefined) delete process.env.CLIENT_URL;
    else process.env.CLIENT_URL = prevClientUrl;

    await new Promise((resolve) => server.close(resolve));
  }

  console.log(`\nSEC-05 Security Headers & CSP tests complete: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Fatal SEC-05 test error:", err);
  process.exit(1);
});
