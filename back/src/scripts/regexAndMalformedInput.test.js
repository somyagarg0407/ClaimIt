/**
 * regexAndMalformedInput.test.js
 *
 * Automated security & regression tests for SEC-06:
 * Regex Injection, ReDoS & Malformed Input Handling.
 *
 * Run: npm run test:regex-security (from back/)
 */

const assert = require("assert");
const http = require("http");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET = process.env.JWT_SECRET || "claimit_sec06_test_jwt_secret";
process.env.OTP_HASH_SECRET =
  process.env.OTP_HASH_SECRET || "claimit_sec06_otp_hmac_secret_32_bytes_ok";
process.env.CLIENT_URL = process.env.CLIENT_URL || "https://claimit.example";

const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_sec06_regex"
);

const app = require("../app");
const User = require("../models/User.model");
const Scheme = require("../models/Scheme.model");
const schemeController = require("../controllers/scheme.controller");

const { escapeRegex, parseScalarQueryParam, parseMultiValueQueryParam } =
  schemeController._internal;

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

function requestRaw(port, route, { method = "GET", bodyStr, headers = {}, token } = {}) {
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

function buildSchemeDoc(overrides = {}) {
  return {
    name: "Test Scheme",
    estimatedBenefit: "₹6,000/year",
    category: ["Farmers"],
    department: "Ministry of Agriculture",
    description: {
      shortDescription: "Test short description",
      fullDescription: "Test full description",
    },
    application: {
      status: "Active",
    },
    officialLinks: {
      officialWebsite: "https://example.gov.in",
      applicationPortal: "https://example.gov.in/apply",
    },
    eligibility: {
      gender: [],
      states: [],
      occupations: [],
      casteCategories: [],
      education: [],
    },
    tags: ["test"],
    ...overrides,
  };
}

async function run() {
  console.log("\n--- UNIT TESTS: SEC-06 Regex Escaping & Query Validation ---");

  await test("U1. escapeRegex neutralizes all regex metacharacters into literal matchers", () => {
    const special = "([.*+?^${}|\\])";
    const escaped = escapeRegex(special);
    const rx = new RegExp(`^${escaped}$`, "i");
    assert.strictEqual(rx.test(special), true);
    assert.strictEqual(rx.test("anything"), false);
    assert.strictEqual(rx.test("Farmer"), false);
  });

  await test("U2. parseScalarQueryParam & parseMultiValueQueryParam validate types, arrays, objects, and lengths", () => {
    assert.deepStrictEqual(parseScalarQueryParam("Farmer", "gender"), {
      ok: true,
      value: "Farmer",
    });
    assert.strictEqual(parseScalarQueryParam(["a", "b"], "gender").ok, false);
    assert.strictEqual(parseScalarQueryParam({ $ne: "Male" }, "gender").ok, false);
    assert.strictEqual(parseScalarQueryParam("x".repeat(201), "search", { maxLength: 200 }).ok, false);

    assert.deepStrictEqual(parseMultiValueQueryParam("Farmers, Education", "category"), {
      ok: true,
      values: ["Farmers", "Education"],
    });
    assert.deepStrictEqual(parseMultiValueQueryParam(["Farmers", "Education"], "category"), {
      ok: true,
      values: ["Farmers", "Education"],
    });
    assert.strictEqual(parseMultiValueQueryParam({ $ne: "Farmers" }, "category").ok, false);
    assert.strictEqual(parseMultiValueQueryParam([{ $ne: "Farmers" }], "category").ok, false);
    assert.strictEqual(parseMultiValueQueryParam("a".repeat(101), "occupation").ok, false);
  });

  await test("U3. Adversarial ReDoS-like inputs remain purely literal after escaping", () => {
    const adversarial = "((a+)+)+$";
    const escaped = escapeRegex(adversarial);
    const rx = new RegExp(`^${escaped}$`, "i");
    const nonMatching = `${"a".repeat(5000)}!`;
    assert.strictEqual(rx.test(nonMatching), false);
    assert.strictEqual(rx.test(adversarial), true);
  });

  console.log("\n--- INTEGRATION TESTS: SEC-06 Schemes, Eligibility & User Endpoints ---");

  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();

  try {
    const user = await User.create({
      fullName: "SEC06 Tester",
      email: "sec06.tester@example.com",
      password: await bcrypt.hash("TestPass123", 10),
      authProvider: "local",
      emailVerified: true,
      registrationOtpPending: false,
      age: 28,
      gender: "Female",
      state: "Delhi",
      annualIncome: 150000,
      occupation: "Farmer",
      category: "General",
      education: "Undergraduate",
    });

    const loginRes = await requestRaw(port, "/api/auth/login", {
      method: "POST",
      bodyStr: JSON.stringify({
        email: "sec06.tester@example.com",
        password: "TestPass123",
      }),
    });
    assert.strictEqual(loginRes.status, 200);
    const token = loginRes.json.token;

    await Scheme.create([
      buildSchemeDoc({
        name: "PM-KISAN Farmer Support",
        category: ["Farmers"],
        eligibility: {
          occupations: ["Farmer"],
          states: [],
          gender: [],
          casteCategories: [],
          education: [],
        },
        tags: ["agriculture", "cash assistance"],
      }),
      buildSchemeDoc({
        name: "Merit Student Scholarship",
        category: ["Education"],
        eligibility: {
          occupations: ["Student"],
          states: ["Delhi"],
          gender: ["Female"],
          casteCategories: ["General"],
          education: ["12th Pass"],
        },
        tags: ["scholarship"],
      }),
      buildSchemeDoc({
        name: "Self Employed Micro Credit",
        category: ["Business & Entrepreneurship"],
        eligibility: {
          occupations: ["Self Employed"],
          states: ["Maharashtra"],
          gender: [],
          casteCategories: [],
          education: [],
        },
        tags: ["business loan"],
      }),
      buildSchemeDoc({
        name: "Special Literal Char Scheme (A+B) [2026]",
        category: ["Social Welfare"],
        eligibility: {
          occupations: ["Worker (Temp)*"],
          states: [],
          gender: [],
          casteCategories: [],
          education: [],
        },
        tags: ["literal*test", "a+b"],
      }),
    ]);

    await test("1. Normal occupation & alias search continues working", async () => {
      const farmer = await requestRaw(port, "/api/schemes?occupation=Farmer");
      assert.strictEqual(farmer.status, 200);
      assert.ok(farmer.json.schemes.some((s) => s.name === "PM-KISAN Farmer Support"));

      const selfEmp = await requestRaw(port, "/api/schemes?occupation=Self-employed");
      assert.strictEqual(selfEmp.status, 200);
      assert.ok(selfEmp.json.schemes.some((s) => s.name === "Self Employed Micro Credit"));
    });

    await test("2. GET /api/schemes?occupation=( does not crash and returns 200", async () => {
      const res = await requestRaw(port, "/api/schemes?occupation=(");
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.success, true);
      assert.ok(Array.isArray(res.json.schemes));
    });

    await test("3. GET /api/schemes?occupation=[ and search=[ do not crash", async () => {
      const occBracket = await requestRaw(port, "/api/schemes?occupation=%5B");
      assert.strictEqual(occBracket.status, 200);
      assert.strictEqual(occBracket.json.success, true);

      const searchBracket = await requestRaw(port, "/api/schemes?search=%5B");
      assert.strictEqual(searchBracket.status, 200);
      assert.ok(
        searchBracket.json.schemes.some((s) => s.name.includes("[2026]"))
      );
    });

    await test("4. Regex metacharacters (*, +, ., $, ^, |, backslash) act as literal search, never wildcard", async () => {
      const wildcardOcc = await requestRaw(
        port,
        `/api/schemes?occupation=${encodeURIComponent(".*")}`
      );
      assert.strictEqual(wildcardOcc.status, 200);
      assert.strictEqual(
        wildcardOcc.json.schemes.some((s) => s.name === "PM-KISAN Farmer Support"),
        false,
        "Unrestricted schemes aside, literal '.*' must not match 'Farmer'"
      );

      const exactSpecialOcc = await requestRaw(
        port,
        `/api/schemes?occupation=${encodeURIComponent("Worker (Temp)*")}`
      );
      assert.strictEqual(exactSpecialOcc.status, 200);
      assert.ok(
        exactSpecialOcc.json.schemes.some((s) =>
          s.name.includes("Special Literal Char Scheme")
        )
      );

      const specialChars = ["*", "+", ".", "$", "^", "|", "\\", "?", "{1,2}"];
      for (const ch of specialChars) {
        const occRes = await requestRaw(
          port,
          `/api/schemes?occupation=${encodeURIComponent(ch)}`
        );
        assert.strictEqual(occRes.status, 200);
        const searchRes = await requestRaw(
          port,
          `/api/schemes?search=${encodeURIComponent(ch)}`
        );
        assert.strictEqual(searchRes.status, 200);
      }
    });

    await test("5 & 11. Malformed & adversarial ReDoS-like inputs never return 500 or hang", async () => {
      const payloads = [
        "((a+)+)+$",
        "([a-zA-Z]+)*$",
        "(x+x+)+y",
        "(?<bad",
        "\\",
        "[a-z",
        "a{999999}",
      ];
      for (const p of payloads) {
        const occRes = await requestRaw(
          port,
          `/api/schemes?occupation=${encodeURIComponent(p)}`
        );
        assert.strictEqual(occRes.status, 200);
        const searchRes = await requestRaw(
          port,
          `/api/schemes?search=${encodeURIComponent(p)}`
        );
        assert.strictEqual(searchRes.status, 200);
      }
    });

    await test("6. Long search and filter strings are cleanly rejected with 400 (not 500)", async () => {
      const longSearch = await requestRaw(
        port,
        `/api/schemes?search=${"a".repeat(250)}`
      );
      assert.strictEqual(longSearch.status, 400);
      assert.strictEqual(longSearch.json?.code, "INVALID_QUERY");

      const longOcc = await requestRaw(
        port,
        `/api/schemes?occupation=${"a".repeat(120)}`
      );
      assert.strictEqual(longOcc.status, 400);
      assert.strictEqual(longOcc.json?.code, "INVALID_QUERY");

      const tooManyCats = Array.from({ length: 25 }, (_, i) => `cat${i}`).join(",");
      const manyCatRes = await requestRaw(
        port,
        `/api/schemes?category=${encodeURIComponent(tooManyCats)}`
      );
      assert.strictEqual(manyCatRes.status, 400);
      assert.strictEqual(manyCatRes.json?.code, "INVALID_QUERY");
    });

    await test("7. Repeated query parameters are handled safely without HTTP 500", async () => {
      const repeatedCat = await requestRaw(
        port,
        "/api/schemes?category=Farmers&category=Education"
      );
      assert.strictEqual(repeatedCat.status, 200);
      assert.strictEqual(repeatedCat.json.schemes.length, 2);

      const repeatedOcc = await requestRaw(
        port,
        "/api/schemes?occupation=Farmer&occupation=Student"
      );
      assert.strictEqual(repeatedOcc.status, 200);
      assert.ok(repeatedOcc.json.schemes.some((s) => s.name === "PM-KISAN Farmer Support"));
      assert.ok(repeatedOcc.json.schemes.some((s) => s.name === "Merit Student Scholarship"));

      const repeatedScalar = await requestRaw(
        port,
        "/api/schemes?benefitType=cash&benefitType=loan"
      );
      assert.strictEqual(repeatedScalar.status, 400);
      assert.strictEqual(repeatedScalar.json?.code, "INVALID_QUERY");
    });

    await test("8. Unexpected object/operator query params & repeated scalar params are safely blocked or rejected without 500", async () => {
      // Under Express 5 default 'simple' query parser, bracket keys like category[$ne]
      // remain literal unparsed keys and cannot inject Mongo operators or crash .split().
      const bracketQueries = [
        "/api/schemes?category[$ne]=Farmers",
        "/api/schemes?gender[$ne]=Male",
        "/api/schemes?occupation[$regex]=.*",
        "/api/schemes?status[$ne]=Active",
      ];
      for (const pathWithObj of bracketQueries) {
        const res = await requestRaw(port, pathWithObj);
        assert.strictEqual(res.status, 200, `Expected safe 200 for ${pathWithObj}, got ${res.status}`);
        assert.strictEqual(res.json?.success, true);
      }

      // Repeated scalar params produce arrays in Express 5 and are rejected with 400.
      for (const repeatedScalarPath of [
        "/api/schemes?search=a&search=b",
        "/api/schemes?gender=Male&gender=Female",
        "/api/schemes?benefitType=cash&benefitType=loan",
        "/api/schemes?status=Active&status=Closed",
      ]) {
        const res = await requestRaw(port, repeatedScalarPath);
        assert.strictEqual(res.status, 400, `Expected 400 for ${repeatedScalarPath}, got ${res.status}`);
        assert.strictEqual(res.json?.code, "INVALID_QUERY");
      }

      // Even if an extended query parser were used and produced req.query objects,
      // getAllSchemes rejects operator objects with 400 INVALID_QUERY.
      for (const objQuery of [
        { category: { $ne: "Farmers" } },
        { occupation: { $regex: ".*" } },
        { gender: { $ne: "Male" } },
        { status: { $ne: "Active" } },
      ]) {
        let capturedStatus = null;
        let capturedBody = null;
        await schemeController.getAllSchemes(
          { query: objQuery, headers: {} },
          {
            status(code) {
              capturedStatus = code;
              return this;
            },
            json(payload) {
              capturedBody = payload;
              return this;
            },
          }
        );
        assert.strictEqual(capturedStatus, 400);
        assert.strictEqual(capturedBody?.code, "INVALID_QUERY");
      }
    });

    await test("9 & 10. Existing category, filter, search & eligibility behavior preserved", async () => {
      const catRes = await requestRaw(port, "/api/schemes?category=Education");
      assert.strictEqual(catRes.status, 200);
      assert.strictEqual(catRes.json.schemes.length, 1);
      assert.strictEqual(catRes.json.schemes[0].name, "Merit Student Scholarship");

      const benefitRes = await requestRaw(port, "/api/schemes?benefitType=cash");
      assert.strictEqual(benefitRes.status, 200);
      assert.ok(benefitRes.json.schemes.some((s) => s.name === "PM-KISAN Farmer Support"));

      const searchRes = await requestRaw(port, "/api/schemes?search=Micro");
      assert.strictEqual(searchRes.status, 200);
      assert.strictEqual(searchRes.json.schemes[0].name, "Self Employed Micro Credit");

      const eligRes = await requestRaw(port, "/api/eligibility", { token });
      assert.strictEqual(eligRes.status, 200);
      assert.strictEqual(eligRes.json.success, true);
      assert.ok(Array.isArray(eligRes.json.data));
      assert.ok(eligRes.json.data.some((s) => s.name === "PM-KISAN Farmer Support"));
    });

    await test("12. GET /users/me handles malformed query params & PUT /users/me + PATCH /users/preferences reject missing/null/array/primitive bodies with 400", async () => {
      const getMalformed = await requestRaw(
        port,
        "/api/users/me?foo=(&a=1&a=2&x[$ne]=1",
        { token }
      );
      assert.strictEqual(getMalformed.status, 200);
      assert.strictEqual(String(getMalformed.json.user._id), String(user._id));

      // PUT /users/me without body -> 400, no DB mutation
      const putNoBody = await requestRaw(port, "/api/users/me", {
        method: "PUT",
        token,
      });
      assert.strictEqual(putNoBody.status, 400);
      assert.strictEqual(putNoBody.json?.code, "INVALID_REQUEST_BODY");

      // PUT /users/me with array -> 400 INVALID_REQUEST_BODY
      const putArray = await requestRaw(port, "/api/users/me", {
        method: "PUT",
        token,
        bodyStr: "[]",
      });
      assert.strictEqual(putArray.status, 400);
      assert.strictEqual(putArray.json?.code, "INVALID_REQUEST_BODY");

      // PUT /users/me with JSON primitives (null, string, number) -> 400 INVALID_JSON (strict JSON parser)
      for (const badBody of ["null", '"hello"', "123"]) {
        const res = await requestRaw(port, "/api/users/me", {
          method: "PUT",
          token,
          bodyStr: badBody,
        });
        assert.strictEqual(res.status, 400, `Expected 400 for body ${badBody}, got ${res.status}`);
        assert.strictEqual(res.json?.code, "INVALID_JSON");
      }

      // PUT /users/me with oversized string / non-finite / wrong types -> 400
      const oversizedName = await requestRaw(port, "/api/users/me", {
        method: "PUT",
        token,
        bodyStr: JSON.stringify({ fullName: "A".repeat(130) }),
      });
      assert.strictEqual(oversizedName.status, 400);

      // PATCH /users/preferences without body / array -> 400 INVALID_REQUEST_BODY; null -> 400 INVALID_JSON
      const prefNoBody = await requestRaw(port, "/api/users/preferences", {
        method: "PATCH",
        token,
      });
      assert.strictEqual(prefNoBody.status, 400);
      assert.strictEqual(prefNoBody.json?.code, "INVALID_REQUEST_BODY");

      const prefArray = await requestRaw(port, "/api/users/preferences", {
        method: "PATCH",
        token,
        bodyStr: "[]",
      });
      assert.strictEqual(prefArray.status, 400);
      assert.strictEqual(prefArray.json?.code, "INVALID_REQUEST_BODY");

      const prefNull = await requestRaw(port, "/api/users/preferences", {
        method: "PATCH",
        token,
        bodyStr: "null",
      });
      assert.strictEqual(prefNull.status, 400);
      assert.strictEqual(prefNull.json?.code, "INVALID_JSON");

      // Confirm user record untouched
      const afterUser = await User.findById(user._id).lean();
      assert.strictEqual(afterUser.fullName, "SEC06 Tester");

      // Valid PUT /users/me still succeeds
      const validPut = await requestRaw(port, "/api/users/me", {
        method: "PUT",
        token,
        bodyStr: JSON.stringify({ fullName: "SEC06 Updated" }),
      });
      assert.strictEqual(validPut.status, 200);
      assert.strictEqual(validPut.json.user.fullName, "SEC06 Updated");
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }

  console.log(`\nSEC-06 Regex & Malformed Input tests complete: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Fatal SEC-06 test error:", err);
  process.exit(1);
});
