/**
 * proxyIpRateLimit.test.js
 *
 * Security tests for SEC-03: Reverse-Proxy IP Handling & Rate-Limit Security
 * Covers:
 * 1. Direct requests with no proxy (TRUST_PROXY unset / false)
 * 2. Direct requests with forged X-Forwarded-For & X-Forwarded-Proto headers
 * 3. Requests through a configured trusted proxy (CIDR/preset)
 * 4. Multi-hop trusted proxies (CIDR/preset chain & explicit confirmed hop count)
 * 5. Malformed X-Forwarded-For values (cannot bypass limits or pollute buckets)
 * 6. Rotating forged X-Forwarded-For headers across repeated requests
 * 7. ClaimIt auth & contact rate-limit enforcement under header manipulation
 * 8. Preservation of SEC-02 thresholds, HTTP 429, Retry-After, X-RateLimit-* headers
 * 9. Isolation across distinct legitimate client IPs behind a trusted proxy
 * 10. Startup configuration validation rejecting unsafe/invalid TRUST_PROXY values
 *
 * Run: node src/scripts/proxyIpRateLimit.test.js (from back/)
 */

const assert = require("assert");
const http = require("http");
const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET = process.env.JWT_SECRET || "claimit_sec03_test_jwt_secret";
process.env.OTP_HASH_SECRET =
  process.env.OTP_HASH_SECRET || "claimit_sec03_otp_hmac_secret_32_bytes_ok";
process.env.CONTACT_TO_EMAIL =
  process.env.CONTACT_TO_EMAIL || "support@claimit.test";

const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_sec03_proxy"
);

const app = require("../app");
const authRoutes = require("../routes/auth.routes");
const User = require("../models/User.model");
const emailService = require("../services/email.service");
const {
  parseTrustProxyConfig,
  configureTrustProxy,
} = require("../config/proxy.config");
const {
  createRateLimiter,
  normalizeIpAddress,
  resolveClientIp,
} = require("../middlewares/rateLimit.middleware");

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

async function api(baseUrl, path, { method = "GET", headers = {}, body } = {}) {
  const reqHeaders = { ...headers };
  if (body !== undefined && !reqHeaders["Content-Type"]) {
    reqHeaders["Content-Type"] = "application/json";
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, data };
}

function createProbeServer(trustProxySetting, limiterOptions = {}) {
  const probeApp = express();
  probeApp.disable("x-powered-by");
  configureTrustProxy(probeApp, trustProxySetting);

  const limiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 3,
    ...limiterOptions,
  });

  probeApp.post("/probe", limiter, (req, res) => {
    res.status(200).json({
      success: true,
      resolvedIp: resolveClientIp(req),
      expressIp: req.ip,
      expressIps: req.ips,
      secure: req.secure,
    });
  });

  const srv = http.createServer(probeApp);
  return { probeApp, limiter, srv };
}

async function startServer(srv) {
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${srv.address().port}`;
}

async function stopServer(srv) {
  await new Promise((r) => srv.close(r));
}

async function run() {
  console.log("\n--- UNIT & PROXY TOPOLOGY TESTS: SEC-03 Trust Proxy & IP Validation ---");

  await test("10. Startup proxy configuration validation accepts safe configs and rejects unsafe/invalid settings", () => {
    assert.strictEqual(parseTrustProxyConfig(undefined), false);
    assert.strictEqual(parseTrustProxyConfig(null), false);
    assert.strictEqual(parseTrustProxyConfig(""), false);
    assert.strictEqual(parseTrustProxyConfig("   "), false);
    assert.strictEqual(parseTrustProxyConfig(false), false);
    assert.strictEqual(parseTrustProxyConfig("false"), false);
    assert.strictEqual(parseTrustProxyConfig("off"), false);
    assert.strictEqual(parseTrustProxyConfig("none"), false);

    assert.deepStrictEqual(parseTrustProxyConfig("loopback"), ["loopback"]);
    assert.deepStrictEqual(parseTrustProxyConfig("Loopback, uniquelocal"), [
      "loopback",
      "uniquelocal",
    ]);
    assert.deepStrictEqual(parseTrustProxyConfig("10.0.0.0/8, 172.16.0.0/12"), [
      "10.0.0.0/8",
      "172.16.0.0/12",
    ]);
    assert.deepStrictEqual(parseTrustProxyConfig("127.0.0.1, ::1"), [
      "127.0.0.1",
      "::1",
    ]);
    assert.strictEqual(parseTrustProxyConfig("1"), 1);
    assert.strictEqual(parseTrustProxyConfig(2), 2);

    const invalidInputs = [
      true,
      "true",
      "TRUE",
      "*",
      "all",
      "yes",
      "on",
      0,
      "0",
      -1,
      "-2",
      0.5,
      1.5,
      "1.5",
      11,
      "99",
      NaN,
      Infinity,
      "0.0.0.0/0",
      "::/0",
      "0.0.0.0/0.0.0.0",
      "invalid-proxy-token",
      "10.0.0.1/33",
      "loopback,,10.0.0.1",
      "loopback,",
      {},
    ];

    for (const bad of invalidInputs) {
      assert.throws(
        () => parseTrustProxyConfig(bad),
        /Invalid TRUST_PROXY/i,
        `Expected invalid TRUST_PROXY input (${String(bad)}) to throw`
      );
    }
  });

  await test("1 & 2 & 6a. Direct requests without proxy (and untrusted peer) ignore forged X-Forwarded-For and rotating fake IPs", async () => {
    // Both explicit false and a non-loopback CIDR treat local 127.0.0.1 peer as an untrusted direct client
    for (const setting of [false, "10.0.0.0/8"]) {
      const { limiter, srv } = createProbeServer(setting, { maxRequests: 3 });
      const url = await startServer(srv);

      try {
        // Direct request with no proxy header
        const r1 = await api(url, "/probe", { method: "POST" });
        assert.strictEqual(r1.status, 200);
        assert.strictEqual(r1.data.resolvedIp, "127.0.0.1");
        assert.strictEqual(r1.data.secure, false);

        // Forged X-Forwarded-For & X-Forwarded-Proto on direct request
        const r2 = await api(url, "/probe", {
          method: "POST",
          headers: {
            "X-Forwarded-For": "198.51.100.10",
            "X-Forwarded-Proto": "https",
          },
        });
        assert.strictEqual(r2.status, 200);
        assert.strictEqual(r2.data.resolvedIp, "127.0.0.1");
        assert.strictEqual(r2.data.secure, false);

        // Rotating forged IPs cannot bypass rate limit
        const r3 = await api(url, "/probe", {
          method: "POST",
          headers: { "X-Forwarded-For": "198.51.100.11" },
        });
        assert.strictEqual(r3.status, 200);
        assert.strictEqual(r3.headers.get("x-ratelimit-remaining"), "0");

        const r4 = await api(url, "/probe", {
          method: "POST",
          headers: { "X-Forwarded-For": "198.51.100.12" },
        });
        assert.strictEqual(r4.status, 429);
        assert.strictEqual(r4.data.code, "RATE_LIMITED");
        assert.ok(Number(r4.headers.get("retry-after")) >= 1);
        assert.strictEqual(limiter._getStatsForTesting().size, 1);
      } finally {
        await stopServer(srv);
      }
    }
  });

  await test("3 & 9. Configured trusted proxy extracts real client IP, ignores left-side spoofing, and isolates legitimate clients", async () => {
    const { limiter, srv } = createProbeServer("loopback", { maxRequests: 2 });
    const url = await startServer(srv);

    try {
      // Proxy appends real client IP 203.0.113.10 to the right of attacker-supplied 198.51.100.55
      const c1a = await api(url, "/probe", {
        method: "POST",
        headers: {
          "X-Forwarded-For": "198.51.100.55, 203.0.113.10",
          "X-Forwarded-Proto": "https",
        },
      });
      assert.strictEqual(c1a.status, 200);
      assert.strictEqual(c1a.data.resolvedIp, "203.0.113.10");
      assert.strictEqual(c1a.data.secure, true);

      // Same client rotates left-side spoofed IP -> still hits same 203.0.113.10 bucket
      const c1b = await api(url, "/probe", {
        method: "POST",
        headers: { "X-Forwarded-For": "192.0.2.99, 203.0.113.10" },
      });
      assert.strictEqual(c1b.status, 200);
      assert.strictEqual(c1b.headers.get("x-ratelimit-remaining"), "0");

      const c1Blocked = await api(url, "/probe", {
        method: "POST",
        headers: { "X-Forwarded-For": "203.0.113.10" },
      });
      assert.strictEqual(c1Blocked.status, 429);

      // Different legitimate clients (IPv4 & IPv6) remain completely unaffected
      const c2 = await api(url, "/probe", {
        method: "POST",
        headers: { "X-Forwarded-For": "203.0.113.11" },
      });
      assert.strictEqual(c2.status, 200);
      assert.strictEqual(c2.data.resolvedIp, "203.0.113.11");

      const c3 = await api(url, "/probe", {
        method: "POST",
        headers: { "X-Forwarded-For": "2001:0db8:0000:0000::1" },
      });
      assert.strictEqual(c3.status, 200);
      assert.strictEqual(c3.data.resolvedIp, "2001:db8::1");
      assert.strictEqual(limiter._getStatsForTesting().size, 3);
    } finally {
      await stopServer(srv);
    }
  });

  await test("4. Multi-hop trusted proxies resolve actual client IP via CIDR chain or confirmed hop count", async () => {
    // 4a. Variable-hop CIDR allowlist (CDN 172.16.0.5 -> Edge LB 10.1.2.3 -> Local proxy 127.0.0.1)
    const cidrServer = createProbeServer("loopback, 10.0.0.0/8, 172.16.0.0/12", {
      maxRequests: 2,
    });
    const cidrUrl = await startServer(cidrServer.srv);

    try {
      const res1 = await api(cidrUrl, "/probe", {
        method: "POST",
        headers: {
          "X-Forwarded-For": "198.51.100.88, 203.0.113.42, 172.16.0.5, 10.1.2.3",
        },
      });
      assert.strictEqual(res1.status, 200);
      assert.strictEqual(res1.data.resolvedIp, "203.0.113.42");

      // Same client through only 1 trusted hop -> CIDR trust still resolves 203.0.113.42 without fixed count!
      const res2 = await api(cidrUrl, "/probe", {
        method: "POST",
        headers: {
          "X-Forwarded-For": "203.0.113.42, 10.9.8.7",
        },
      });
      assert.strictEqual(res2.status, 200);
      assert.strictEqual(res2.headers.get("x-ratelimit-remaining"), "0");

      const res3 = await api(cidrUrl, "/probe", {
        method: "POST",
        headers: { "X-Forwarded-For": "203.0.113.42" },
      });
      assert.strictEqual(res3.status, 429);
    } finally {
      await stopServer(cidrServer.srv);
    }

    // 4b. Confirmed 2-hop configuration (e.g. CDN -> PaaS LB -> Express)
    const hopServer = createProbeServer("2", { maxRequests: 2 });
    const hopUrl = await startServer(hopServer.srv);
    try {
      const hopRes = await api(hopUrl, "/probe", {
        method: "POST",
        headers: {
          "X-Forwarded-For": "198.51.100.1, 203.0.113.50, 172.16.10.20",
        },
      });
      assert.strictEqual(hopRes.status, 200);
      assert.strictEqual(hopRes.data.resolvedIp, "203.0.113.50");
    } finally {
      await stopServer(hopServer.srv);
    }
  });

  await test("5. Malformed forwarded IP values cannot pollute rate-limit buckets or bypass limits", async () => {
    assert.strictEqual(normalizeIpAddress("not-an-ip"), "");
    assert.strictEqual(normalizeIpAddress("999.999.999.999"), "");
    assert.strictEqual(normalizeIpAddress("203.0.113.5:8080"), "");
    assert.strictEqual(normalizeIpAddress("::ffff:127.0.0.1"), "127.0.0.1");

    const { limiter, srv } = createProbeServer("loopback", { maxRequests: 3 });
    const url = await startServer(srv);

    try {
      // Three different malformed X-Forwarded-For payloads all fall back safely to socket peer 127.0.0.1
      const badPayloads = [
        "garbage-ip-1",
        "999.999.999.999",
        "203.0.113.9, 1.2.3.4:9000",
      ];
      for (const bad of badPayloads) {
        const res = await api(url, "/probe", {
          method: "POST",
          headers: { "X-Forwarded-For": bad },
        });
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.data.resolvedIp, "127.0.0.1");
      }

      // 4th malformed request hits 429; Map has only 1 bucket (no arbitrary key pollution!)
      const blocked = await api(url, "/probe", {
        method: "POST",
        headers: { "X-Forwarded-For": "<script>alert(1)</script>" },
      });
      assert.strictEqual(blocked.status, 429);
      assert.strictEqual(limiter._getStatsForTesting().size, 1);
      assert.deepStrictEqual(limiter._getStatsForTesting().keys, ["ip:127.0.0.1"]);

      // If proxy appends valid real IP after client garbage, valid IP is extracted cleanly
      const cleanAfterGarbage = await api(url, "/probe", {
        method: "POST",
        headers: { "X-Forwarded-For": "garbage-client-header, 203.0.113.61" },
      });
      assert.strictEqual(cleanAfterGarbage.status, 200);
      assert.strictEqual(cleanAfterGarbage.data.resolvedIp, "203.0.113.61");
    } finally {
      await stopServer(srv);
    }
  });

  await test("11 (3A). normalizeIpAddress canonicalizes all IPv4-mapped IPv6 forms, preserves IPv4/genuine IPv6, and rejects malformed IPs", () => {
    const mappedFormsFor203 = [
      "203.0.113.10",
      "::ffff:203.0.113.10",
      "::FFFF:203.0.113.10",
      "0:0:0:0:0:ffff:203.0.113.10",
      "0000:0000:0000:0000:0000:ffff:203.0.113.10",
      "::ffff:cb00:710a",
      "::FFFF:CB00:710A",
      "0:0:0:0:0:ffff:cb00:710a",
      "0000:0000:0000:0000:0000:FFFF:CB00:710A",
    ];
    for (const addr of mappedFormsFor203) {
      assert.strictEqual(
        normalizeIpAddress(addr),
        "203.0.113.10",
        `Expected ${addr} to normalize to 203.0.113.10`
      );
    }

    assert.strictEqual(normalizeIpAddress("::ffff:127.0.0.1"), "127.0.0.1");
    assert.strictEqual(normalizeIpAddress("0:0:0:0:0:ffff:127.0.0.1"), "127.0.0.1");
    assert.strictEqual(normalizeIpAddress("::ffff:7f00:1"), "127.0.0.1");
    assert.strictEqual(normalizeIpAddress("::ffff:0.0.0.0"), "0.0.0.0");
    assert.strictEqual(normalizeIpAddress("::ffff:0.0.0.1"), "0.0.0.1");
    assert.strictEqual(normalizeIpAddress("::ffff:255.255.255.255"), "255.255.255.255");

    // Genuine IPv6 addresses must remain canonical IPv6 and never be misclassified as IPv4-mapped
    assert.strictEqual(normalizeIpAddress("::1"), "::1");
    assert.strictEqual(normalizeIpAddress("2001:0db8:0000:0000::1"), "2001:db8::1");
    assert.strictEqual(normalizeIpAddress("::203.0.113.10"), "::cb00:710a");
    assert.strictEqual(normalizeIpAddress("64:ff9b::203.0.113.10"), "64:ff9b::cb00:710a");
    assert.strictEqual(normalizeIpAddress("2001:db8::ffff:203.0.113.10"), "2001:db8::ffff:cb00:710a");
    assert.strictEqual(normalizeIpAddress("::ffff:0:1:2"), "::ffff:0:1:2");
    assert.strictEqual(normalizeIpAddress("::ffff:1234"), "::ffff:1234");

    // Malformed & non-string inputs safely normalize to ""
    for (const bad of [
      "",
      "   ",
      null,
      undefined,
      12345,
      {},
      "2001:db8::g",
      ":::1",
      "[2001:db8::1]",
      "999.999.999.999",
      "203.0.113.10:443",
    ]) {
      assert.strictEqual(
        normalizeIpAddress(bad),
        "",
        `Expected invalid input (${String(bad)}) to return empty string`
      );
    }
  });

  await test("12 (3B). Forwarded-header edge cases: empty, whitespace, comma-only, malformed IPv6, duplicate header lines & conflicting X-Real-IP", async () => {
    // 1. Empty, whitespace, comma-only & invalid IPv6 under loopback and hop-count "1"
    for (const setting of ["loopback", 1]) {
      const { limiter, srv } = createProbeServer(setting, { maxRequests: 8 });
      const url = await startServer(srv);
      try {
        for (const edgeXff of [
          "",
          "   ",
          ", , ",
          "2001:db8::g",
          ":::1",
          "[2001:db8::1]",
        ]) {
          const res = await api(url, "/probe", {
            method: "POST",
            headers: { "X-Forwarded-For": edgeXff },
          });
          assert.strictEqual(res.status, 200);
          assert.strictEqual(
            res.data.resolvedIp,
            "127.0.0.1",
            `Expected fallback to 127.0.0.1 for XFF=${JSON.stringify(edgeXff)} under TRUST_PROXY=${setting}`
          );
        }
        assert.strictEqual(limiter._getStatsForTesting().size, 1);
        assert.deepStrictEqual(limiter._getStatsForTesting().keys, ["ip:127.0.0.1"]);
      } finally {
        await stopServer(srv);
      }
    }

    // 2. Duplicate X-Forwarded-For HTTP header lines (raw http.request array header) & conflicting X-Real-IP
    const { srv } = createProbeServer("loopback", { maxRequests: 5 });
    const url = await startServer(srv);
    const parsedUrl = new URL(url);
    try {
      const dupResult = await new Promise((resolve, reject) => {
        const req = http.request(
          {
            hostname: parsedUrl.hostname,
            port: parsedUrl.port,
            path: "/probe",
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Forwarded-For": ["198.51.100.77", "203.0.113.88"],
              "X-Real-IP": "198.51.100.5",
            },
          },
          (res) => {
            let raw = "";
            res.on("data", (chunk) => {
              raw += chunk;
            });
            res.on("end", () => {
              resolve({ status: res.statusCode, data: JSON.parse(raw) });
            });
          }
        );
        req.on("error", reject);
        req.end();
      });
      assert.strictEqual(dupResult.status, 200);
      assert.strictEqual(dupResult.data.resolvedIp, "203.0.113.88");

      // Conflicting X-Real-IP alone without X-Forwarded-For is ignored; with XFF, XFF governs
      const conflictOnlyRealIp = await api(url, "/probe", {
        method: "POST",
        headers: { "X-Real-IP": "198.51.100.5" },
      });
      assert.strictEqual(conflictOnlyRealIp.data.resolvedIp, "127.0.0.1");

      const conflictBoth = await api(url, "/probe", {
        method: "POST",
        headers: {
          "X-Real-IP": "198.51.100.5",
          "X-Forwarded-For": "203.0.113.89",
        },
      });
      assert.strictEqual(conflictBoth.data.resolvedIp, "203.0.113.89");
    } finally {
      await stopServer(srv);
    }
  });

  await test("13a (3C). Equivalent IPv4-mapped IPv6 representations share the exact same rate-limit bucket", async () => {
    const { limiter, srv } = createProbeServer("loopback", { maxRequests: 3 });
    const url = await startServer(srv);

    try {
      const r1 = await api(url, "/probe", {
        method: "POST",
        headers: { "X-Forwarded-For": "203.0.113.10" },
      });
      assert.strictEqual(r1.status, 200);
      assert.strictEqual(r1.data.resolvedIp, "203.0.113.10");
      assert.strictEqual(r1.headers.get("x-ratelimit-remaining"), "2");

      const r2 = await api(url, "/probe", {
        method: "POST",
        headers: { "X-Forwarded-For": "::ffff:203.0.113.10" },
      });
      assert.strictEqual(r2.status, 200);
      assert.strictEqual(r2.data.resolvedIp, "203.0.113.10");
      assert.strictEqual(r2.headers.get("x-ratelimit-remaining"), "1");

      const r3 = await api(url, "/probe", {
        method: "POST",
        headers: { "X-Forwarded-For": "0:0:0:0:0:ffff:203.0.113.10" },
      });
      assert.strictEqual(r3.status, 200);
      assert.strictEqual(r3.data.resolvedIp, "203.0.113.10");
      assert.strictEqual(r3.headers.get("x-ratelimit-remaining"), "0");

      // 4th request using compressed hex notation MUST hit the exhausted bucket (429)
      const r4 = await api(url, "/probe", {
        method: "POST",
        headers: { "X-Forwarded-For": "::ffff:cb00:710a" },
      });
      assert.strictEqual(r4.status, 429);
      assert.strictEqual(r4.data.code, "RATE_LIMITED");
      assert.strictEqual(limiter._getStatsForTesting().size, 1);
      assert.deepStrictEqual(limiter._getStatsForTesting().keys, ["ip:203.0.113.10"]);
    } finally {
      await stopServer(srv);
    }
  });

  await test("14 (3D). Hop-count underflow & direct origin exposure demonstrate why CIDR allowlists or origin firewalling are required", async () => {
    // When TRUST_PROXY=2 (expecting 2 proxies) receives only 1 proxy hop (or direct 0-hop traffic),
    // Express walks past the expected hop boundary and trusts attacker-supplied left-side XFF.
    const hopUnderflowServer = createProbeServer(2, { maxRequests: 5 });
    const hopUrl = await startServer(hopUnderflowServer.srv);
    try {
      const oneHopRes = await api(hopUrl, "/probe", {
        method: "POST",
        headers: { "X-Forwarded-For": "198.51.100.99, 203.0.113.50" },
      });
      assert.strictEqual(oneHopRes.status, 200);
      assert.strictEqual(oneHopRes.data.resolvedIp, "198.51.100.99");

      const directOriginRes = await api(hopUrl, "/probe", {
        method: "POST",
        headers: { "X-Forwarded-For": "198.51.100.200" },
      });
      assert.strictEqual(directOriginRes.status, 200);
      assert.strictEqual(directOriginRes.data.resolvedIp, "198.51.100.200");
    } finally {
      await stopServer(hopUnderflowServer.srv);
    }

    // By contrast, explicit proxy IP/CIDR trust ("loopback, 10.0.0.0/8") stops at the real client IP
    // even when only 1 trusted hop is traversed instead of 2!
    const cidrSafeServer = createProbeServer("loopback, 10.0.0.0/8", { maxRequests: 5 });
    const cidrUrl = await startServer(cidrSafeServer.srv);
    try {
      const cidrOneHop = await api(cidrUrl, "/probe", {
        method: "POST",
        headers: { "X-Forwarded-For": "198.51.100.99, 203.0.113.50" },
      });
      assert.strictEqual(cidrOneHop.status, 200);
      assert.strictEqual(cidrOneHop.data.resolvedIp, "203.0.113.50");
    } finally {
      await stopServer(cidrSafeServer.srv);
    }
  });

  console.log("\n--- INTEGRATION TESTS: SEC-03 ClaimIt Auth & Contact Endpoints ---");

  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  emailService.setTransporterForTesting({
    async sendMail(opts) {
      return { messageId: "sec03-mock", accepted: [opts.to] };
    },
  });

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  try {
    await User.create({
      fullName: "SEC03 Test User",
      email: "sec03.user@example.com",
      password: await bcrypt.hash("CorrectPass123", 10),
      authProvider: "local",
      emailVerified: true,
      registrationOtpPending: false,
      tokenVersion: 0,
    });

    await test("7a & 8. Direct ClaimIt /auth/login & /contact reject forged X-Forwarded-For bypass & enforce SEC-02 limits", async () => {
      configureTrustProxy(app, false);
      authRoutes._rateLimitersForTesting.resetAll();

      // Untrusted X-Forwarded-Proto must NOT emit HSTS
      const healthHttp = await api(baseUrl, "/health", {
        headers: { "X-Forwarded-Proto": "https" },
      });
      assert.strictEqual(healthHttp.status, 200);
      assert.strictEqual(healthHttp.headers.get("strict-transport-security"), null);

      // 10 failed login attempts with DIFFERENT forged X-Forwarded-For headers must still trigger 429 on 11th!
      for (let i = 0; i < 10; i += 1) {
        const res = await api(baseUrl, "/auth/login", {
          method: "POST",
          headers: { "X-Forwarded-For": `198.51.100.${i + 1}` },
          body: { email: "sec03.user@example.com", password: "WrongPassword" },
        });
        assert.strictEqual(res.status, 401);
      }

      const blockedLogin = await api(baseUrl, "/auth/login", {
        method: "POST",
        headers: { "X-Forwarded-For": "198.51.100.250" },
        body: { email: "sec03.user@example.com", password: "WrongPassword" },
      });
      assert.strictEqual(blockedLogin.status, 429);
      assert.strictEqual(blockedLogin.data.code, "RATE_LIMITED");
      assert.strictEqual(blockedLogin.headers.get("x-ratelimit-limit"), "10");
      assert.strictEqual(blockedLogin.headers.get("x-ratelimit-remaining"), "0");
      assert.ok(Number(blockedLogin.headers.get("retry-after")) >= 1);

      // Contact endpoint (5 per 15m) cannot be bypassed by forged X-Forwarded-For
      for (let i = 0; i < 5; i += 1) {
        const c = await api(baseUrl, "/contact", {
          method: "POST",
          headers: { "X-Forwarded-For": `203.0.113.${i + 10}` },
          body: {
            name: "Tester",
            email: "tester@example.com",
            topic: "Support",
            message: "Testing SEC-03 rate limit enforcement on contact form.",
          },
        });
        assert.strictEqual(c.status, 200);
      }

      const blockedContact = await api(baseUrl, "/contact", {
        method: "POST",
        headers: { "X-Forwarded-For": "203.0.113.200" },
        body: {
          name: "Tester",
          email: "tester@example.com",
          topic: "Support",
          message: "6th contact request should be blocked.",
        },
      });
      assert.strictEqual(blockedContact.status, 429);
      assert.strictEqual(blockedContact.data.code, "RATE_LIMITED");
    });

    await test("7b. Behind configured trusted proxy, ClaimIt /auth/forgot-password isolates distinct clients while blocking spoofers", async () => {
      configureTrustProxy(app, "loopback");
      authRoutes._rateLimitersForTesting.resetAll();

      // Trusted proxy + HTTPS emits HSTS cleanly
      const healthHttps = await api(baseUrl, "/health", {
        headers: {
          "X-Forwarded-For": "203.0.113.15",
          "X-Forwarded-Proto": "https",
        },
      });
      assert.strictEqual(healthHttps.status, 200);
      assert.ok(healthHttps.headers.get("strict-transport-security"));

      // Client A (203.0.113.30) exhausts forgot-password (5/15m) even when left-side spoofed IPs rotate
      for (let i = 0; i < 5; i += 1) {
        const res = await api(baseUrl, "/auth/forgot-password", {
          method: "POST",
          headers: {
            "X-Forwarded-For": `198.51.100.${i + 1}, 203.0.113.30`,
          },
          body: { email: `nobody${i}@example.com` },
        });
        assert.strictEqual(res.status, 200);
      }

      const clientABlocked = await api(baseUrl, "/auth/forgot-password", {
        method: "POST",
        headers: { "X-Forwarded-For": "203.0.113.30" },
        body: { email: "nobody6@example.com" },
      });
      assert.strictEqual(clientABlocked.status, 429);
      assert.strictEqual(clientABlocked.data.code, "RATE_LIMITED");

      // Legitimate Client B (203.0.113.31) behind the same proxy is NOT blocked by Client A!
      const clientBAllowed = await api(baseUrl, "/auth/forgot-password", {
        method: "POST",
        headers: { "X-Forwarded-For": "203.0.113.31" },
        body: { email: "sec03.user@example.com" },
      });
      assert.strictEqual(clientBAllowed.status, 200);
    });

    await test("13b (3C). ClaimIt /auth/login enforces shared SEC-02 bucket across all IPv4-mapped IPv6 variants behind trusted proxy", async () => {
      configureTrustProxy(app, "loopback");
      authRoutes._rateLimitersForTesting.resetAll();

      const equivalents = [
        "203.0.113.77",
        "::ffff:203.0.113.77",
        "0:0:0:0:0:ffff:203.0.113.77",
        "::ffff:cb00:714d",
        "0000:0000:0000:0000:0000:FFFF:CB00:714D",
      ];

      for (let i = 0; i < 10; i += 1) {
        const res = await api(baseUrl, "/auth/login", {
          method: "POST",
          headers: { "X-Forwarded-For": equivalents[i % equivalents.length] },
          body: { email: "sec03.user@example.com", password: "WrongPassword" },
        });
        assert.strictEqual(res.status, 401);
      }

      // 11th request using hex form MUST share the same bucket and return 429 RATE_LIMITED
      const blocked = await api(baseUrl, "/auth/login", {
        method: "POST",
        headers: { "X-Forwarded-For": "::ffff:cb00:714d" },
        body: { email: "sec03.user@example.com", password: "WrongPassword" },
      });
      assert.strictEqual(blocked.status, 429);
      assert.strictEqual(blocked.data.code, "RATE_LIMITED");
      assert.strictEqual(
        authRoutes._rateLimitersForTesting.loginAccountLimiter._getStatsForTesting().size,
        1
      );
      assert.deepStrictEqual(
        authRoutes._rateLimitersForTesting.loginAccountLimiter._getStatsForTesting().keys,
        ["ip:203.0.113.77:email:sec03.user@example.com"]
      );
    });
  } finally {
    // Restore fail-closed default trust proxy before closing
    configureTrustProxy(app, process.env.TRUST_PROXY);
    authRoutes._rateLimitersForTesting.resetAll();
    emailService.resetTransporter();
    await stopServer(server);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }

  console.log(`\nSEC-03 Proxy IP & Rate-Limit tests complete: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Fatal SEC-03 test error:", err);
  process.exit(1);
});
