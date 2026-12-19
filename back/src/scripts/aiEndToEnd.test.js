/**
 * aiEndToEnd.test.js
 *
 * Comprehensive automated validation for ClaimIt AI integration across:
 *  - Indian currency normalization (₹50,000, ₹1,50,000, ₹99,50,000, lakhs, crores)
 *  - Provider model resolution, fallback & error classification
 *  - All 8 real-world user profiles across Discover, Eligibility Explanation & Chatbot
 *  - 60 active curated schemes loaded into an isolated throwaway local test database
 */

const assert = require("assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const { resolveSafeTestMongoUri } = require("./testDbGuard");

process.env.JWT_SECRET = process.env.JWT_SECRET || "claimit_ai_e2e_test_secret";
process.env.AI_ENABLED = "true";
process.env.AI_PROVIDER = "gemini";

const TEST_MONGO_URI = resolveSafeTestMongoUri(
  "mongodb://127.0.0.1:27017/claimit_test_ai_e2e"
);

const app = require("../app");
const User = require("../models/User.model");
const Scheme = require("../models/Scheme.model");
const aiProvider = require("../services/ai/ai.provider");
const { aiCache } = require("../services/ai/ai.cache");
const aiRoutes = require("../routes/ai.routes");
const { reviveDates } = require("./seedSchemes");
const {
  _internal: { parseIndianCurrencyFromText, extractIntentDeterministic },
} = require("../services/ai/ai.schemeDiscovery.service");

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  ✗  ${name}`);
    console.error(`     ${err.stack || err.message}`);
  }
}

async function api(baseUrl, route, { method = "GET", token = null, body = null } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}/api${route}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json();
  return { status: res.status, data };
}

function loadDemo60Records() {
  const filePath = path.resolve(
    __dirname,
    "../../../data-pipeline/output/phase5_final_60/final_60_schemes.json"
  );
  const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
  const items = Array.isArray(raw) ? raw : Object.values(raw).find(Array.isArray) || [];
  return items.map((entry) => {
    const rec = { ...(entry.mongooseRecord || entry) };
    // Strip Phase 5 non-schema metadata if present on wrapper, keeping Scheme fields intact
    return reviveDates({
      name: rec.name,
      estimatedBenefit: rec.estimatedBenefit,
      category: rec.category,
      eligibility: rec.eligibility || {},
      requiredDocuments: rec.requiredDocuments || [],
      application: rec.application || { status: "Active" },
      description: rec.description || {},
      department: rec.department,
      officialLinks: rec.officialLinks || {},
      tags: rec.tags || [],
      featured: Boolean(rec.featured),
      sourceVerification: rec.sourceVerification || { verificationStatus: "unverified" },
    });
  });
}

async function run() {
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  const demoRecords = loadDemo60Records();
  assert.strictEqual(demoRecords.length, 60, "Expected 60 demo schemes in final_60_schemes.json");
  await Scheme.insertMany(demoRecords);

  const blankUser = await User.create({
    fullName: "Minimal User",
    email: "minimal.ai.e2e@claimit.test",
    password: "Password123!",
  });
  const tokenBlank = jwt.sign({ _id: blankUser._id }, process.env.JWT_SECRET, {
    expiresIn: "1h",
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const origFetch = global.fetch;

  try {
    console.log("\n--- UNIT TESTS: Indian Currency Normalization & NLU ---");

    await test("C1: Indian currency formats normalize accurately to INR", () => {
      assert.strictEqual(parseIndianCurrencyFromText("family income ₹50,000"), 50000);
      assert.strictEqual(parseIndianCurrencyFromText("income is ₹1,50,000"), 150000);
      assert.strictEqual(parseIndianCurrencyFromText("earning ₹5,00,000 per year"), 500000);
      assert.strictEqual(parseIndianCurrencyFromText("income ₹99,50,000"), 9950000);
      assert.strictEqual(parseIndianCurrencyFromText("income ₹1 lakh"), 100000);
      assert.strictEqual(parseIndianCurrencyFromText("income ₹1.5 lakh per year"), 150000);
      assert.strictEqual(parseIndianCurrencyFromText("family income ₹5 lakh"), 500000);
      assert.strictEqual(parseIndianCurrencyFromText("family income ₹99.5 lakh"), 9950000);
      assert.strictEqual(parseIndianCurrencyFromText("annual income ₹1 crore"), 10000000);
    });

    await test("C2: Deterministic NLU extracts ruralUrban, disability, minority, land & off-topic", () => {
      const farmer = extractIntentDeterministic(
        "I am a 45-year-old farmer from Madhya Pradesh in a rural village owning agricultural land."
      );
      assert.strictEqual(farmer.age, 45);
      assert.strictEqual(farmer.state, "Madhya Pradesh");
      assert.strictEqual(farmer.occupation, "Farmer");
      assert.strictEqual(farmer.residenceType, "Rural");
      assert.strictEqual(farmer.hasAgriculturalLand, true);
      assert.strictEqual(farmer.isGovernmentSchemeQuery, true);

      const offTopic = extractIntentDeterministic("I want to learn Python programming.");
      assert.strictEqual(offTopic.isGovernmentSchemeQuery, false);

      const kisanQuestion = extractIntentDeterministic("Am I eligible for PM-KISAN?");
      assert.strictEqual(
        kisanQuestion.occupation,
        null,
        "Scheme name PM-KISAN must not falsely infer Farmer occupation"
      );
    });

    console.log("\n--- UNIT TESTS: Provider Model Resolution & Error Classification ---");

    await test("P1: Missing GEMINI_MODEL auto-falls back to live free-tier model when fetch succeeds", async () => {
      process.env.GEMINI_API_KEY = "AIzaSyTestFakeKey1234567890123456";
      process.env.GEMINI_MODEL = "gemini-3.5-flash-lite";
      aiProvider.setGeneratorForTesting(null);

      // Stub fetch temporarily via global.fetch ONLY for Gemini domains; pass localhost through!
      global.fetch = async (url, opts) => {
        const strUrl = String(url);
        if (!strUrl.includes("generativelanguage.googleapis.com")) {
          return origFetch(url, opts);
        }
        if (strUrl.endsWith("/models") || strUrl.includes("/models?key=") || !strUrl.includes(":generateContent")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              models: [
                {
                  name: "models/gemini-2.5-flash",
                  supportedGenerationMethods: ["generateContent"],
                },
              ],
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify({ hello: "world" }) }],
                },
              },
            ],
          }),
        };
      };

      const status = await aiProvider.getAiStatus({ refresh: true });
      assert.strictEqual(status.available, true);
      assert.strictEqual(status.model, "gemini-2.5-flash");
      assert.strictEqual(status.statusReason, null);

      const gen = await aiProvider.generateJson({ prompt: "Say hi" });
      assert.strictEqual(gen.ok, true);
      assert.deepStrictEqual(gen.data, { hello: "world" });

      // Test distinct error classification: 401 -> auth_failed
      global.fetch = async (url, opts) => {
        if (!String(url).includes("generativelanguage.googleapis.com")) {
          return origFetch(url, opts);
        }
        return {
          ok: false,
          status: 401,
          json: async () => ({ error: { message: "API key not valid." } }),
        };
      };
      const authFail = await aiProvider.generateJson({ prompt: "Test 401" });
      assert.strictEqual(authFail.ok, false);
      assert.strictEqual(authFail.reason, "auth_failed");

      global.fetch = origFetch;
      delete process.env.GEMINI_MODEL;
    });

    console.log("\n--- E2E INTEGRATION TESTS: 8 Real-World Profiles on 60 Demo Schemes ---");

    // Smart mock AI that handles both Query Extraction and Discovery/Eligibility/Chat prompts
    aiProvider.setGeneratorForTesting(async ({ prompt }) => {
      if (String(prompt).includes("Extract search parameters from the user's request")) {
        // Parse deterministic signals to simulate Gemini NLU accurately
        const qMatch = String(prompt).match(/User query:\s*"([^"]+)"/);
        const qText = qMatch ? qMatch[1] : "";
        const det = extractIntentDeterministic(qText);
        return {
          age: det.age,
          gender: det.gender,
          state: det.state,
          annualIncome: det.annualIncome,
          occupation: det.occupation,
          category: det.category,
          education: det.education,
          ruralUrban: det.residenceType,
          hasDisability: det.hasDisability,
          isMinority: det.isMinority,
          isBpl: det.isBpl,
          hasAgriculturalLand: det.hasAgriculturalLand,
          isGovernmentSchemeQuery: det.isGovernmentSchemeQuery,
          intentTopic: det.categories[0] || "General",
          categories: det.categories,
          keywords: det.keywords,
          missingContext: [],
        };
      }
      if (String(prompt).includes("Matched database schemes (source of truth):")) {
        const idx = String(prompt).indexOf("Matched database schemes (source of truth):");
        const jsonPart = String(prompt).slice(idx).split("\n")[1] || "[]";
        let cands = [];
        try {
          cands = JSON.parse(jsonPart);
        } catch {
          cands = [];
        }
        return {
          summary: `Found ${cands.length} relevant scheme(s) grounded in ClaimIt's database.`,
          followUpQuestions: ["Would you like to check full documents for any scheme?"],
          explanations: cands.map((c) => ({
            schemeId: c.schemeId,
            matchExplanation: `${c.name}: ${c.eligibilityCompatibility}.`,
          })),
        };
      }
      if (String(prompt).includes("<verified_database_context>")) {
        const match = String(prompt).match(
          /<verified_database_context>\s*([\s\S]*?)\s*<\/verified_database_context>/
        );
        const ctx = match ? JSON.parse(match[1]) : {};
        if (ctx.isOffTopic) {
          return {
            reply:
              "That topic is outside Indian government welfare schemes. Tell me if you need scholarships, loans, or benefits.",
            followUpSuggestions: ["Find student scholarships"],
          };
        }
        if (Array.isArray(ctx.hypotheticalAnalysis) && ctx.hypotheticalAnalysis.length > 0) {
          return {
            reply: ctx.hypotheticalAnalysis.join(" "),
            followUpSuggestions: ["What documents do I need?"],
          };
        }
        const first = ctx.schemes?.[0];
        if (first) {
          const failed = (first.unmatchedCriteria || []).join("; ");
          return {
            reply: `${first.name} (${first.eligibilityCompatibility})${
              failed ? ` — Unmet: ${failed}` : ""
            }.`,
            followUpSuggestions: [`What documents do I need for ${first.name}?`],
          };
        }
        return {
          reply: "No matching scheme was found in ClaimIt for those details.",
          followUpSuggestions: ["Find schemes for students"],
        };
      }
      return {
        summary: "Eligibility assessment summary.",
        suitabilityReason: "Matches scheme purpose.",
        nextSteps: ["Verify documents on official portal."],
      };
    });

    await test("TEST 1: Bihar 21yo male OBC UG student ₹1.5L looking for scholarships", async () => {
      aiCache.clear();
      aiRoutes._rateLimiter._resetForTesting();
      const res = await api(baseUrl, "/ai/scheme-discovery", {
        method: "POST",
        token: tokenBlank,
        body: {
          query:
            "I am a 21-year-old male undergraduate student from Bihar, OBC category, family income ₹1.5 lakh per year. I am looking for scholarships.",
        },
      });
      assert.strictEqual(res.status, 200);
      const d = res.data.data;
      assert.strictEqual(d.aiUsed, true);
      assert.strictEqual(d.extractedCriteria.age, 21);
      assert.strictEqual(d.extractedCriteria.gender, "Male");
      assert.strictEqual(d.extractedCriteria.state, "Bihar");
      assert.strictEqual(d.extractedCriteria.annualIncome, 150000);
      assert.strictEqual(d.extractedCriteria.category, "OBC");
      assert.strictEqual(d.extractedCriteria.education, "Undergraduate");
      assert.ok(d.schemes.length > 0, "Expected scholarship recommendations for Bihar OBC student");
      assert.ok(
        d.schemes.some((s) =>
          (s.category || []).some((c) => ["Education", "Students"].includes(c))
        ),
        "Expected Education/Students category scholarship results"
      );
      assert.ok(
        !d.schemes.some(
          (s) =>
            s.name.includes("KALIA") && s.eligibilityCompatibility !== "Not Eligible"
        ),
        "Odisha-only KALIA must never be marked compatible for Bihar user"
      );
    });

    await test("TEST 2: High-income student ₹99.5 lakh rejects income-capped scholarships", async () => {
      aiCache.clear();
      aiRoutes._rateLimiter._resetForTesting();
      const res = await api(baseUrl, "/ai/scheme-discovery", {
        method: "POST",
        token: tokenBlank,
        body: {
          query:
            "I am a 21-year-old male undergraduate student from Bihar, OBC category, family income ₹99.5 lakh per year. I am looking for scholarships.",
        },
      });
      assert.strictEqual(res.status, 200);
      const d = res.data.data;
      assert.strictEqual(d.extractedCriteria.annualIncome, 9950000);
      for (const s of d.schemes) {
        assert.notStrictEqual(
          s.eligibilityCompatibility,
          "Eligible",
          `Scheme "${s.name}" should not be Eligible at ₹99.5L`
        );
      }
      // Specifically confirm an income-capped scholarship in DB marks ₹99.5L as Not Eligible
      const pmYasasvi = await Scheme.findOne({ name: /YASASVI/i }).lean();
      if (pmYasasvi && typeof pmYasasvi.eligibility?.maxAnnualIncome === "number") {
        const expUser = await User.create({
          fullName: "Rich Student Explain",
          email: "rich.explain.e2e@claimit.test",
          password: "Password123!",
          age: 21,
          gender: "Male",
          state: "Bihar",
          annualIncome: 9950000,
          occupation: "Student",
          category: "OBC",
          education: "Undergraduate",
        });
        const expToken = jwt.sign({ _id: expUser._id }, process.env.JWT_SECRET, {
          expiresIn: "1h",
        });
        const expRes = await api(baseUrl, "/ai/eligibility-explanation", {
          method: "POST",
          token: expToken,
          body: { schemeId: pmYasasvi._id },
        });
        assert.strictEqual(expRes.status, 200);
        assert.strictEqual(expRes.data.data.eligibilityCompatibility, "Not Eligible");
        assert.ok(
          expRes.data.data.unmatchedCriteria.some((u) => /income/i.test(u)),
          "Expected explicit income failure criterion"
        );
      }
    });

    await test("TEST 3: Farmer from Madhya Pradesh owning agricultural land -> agri/income support schemes", async () => {
      aiCache.clear();
      aiRoutes._rateLimiter._resetForTesting();
      const res = await api(baseUrl, "/ai/scheme-discovery", {
        method: "POST",
        token: tokenBlank,
        body: {
          query:
            "I am a 45-year-old farmer from Madhya Pradesh. I own agricultural land and want direct income support.",
        },
      });
      assert.strictEqual(res.status, 200);
      const d = res.data.data;
      assert.strictEqual(d.extractedCriteria.age, 45);
      assert.strictEqual(d.extractedCriteria.state, "Madhya Pradesh");
      assert.strictEqual(d.extractedCriteria.occupation, "Farmer");
      assert.strictEqual(d.extractedCriteria.hasAgriculturalLand, true);
      assert.ok(d.schemes.length > 0);
      assert.ok(
        d.schemes.some((s) => /kisan/i.test(s.name) || (s.category || []).includes("Farmers")),
        "Expected farmer / PM-KISAN recommendations"
      );
    });

    await test("TEST 4: 30yo woman entrepreneur from Rajasthan -> entrepreneurship & business schemes", async () => {
      aiCache.clear();
      aiRoutes._rateLimiter._resetForTesting();
      const res = await api(baseUrl, "/ai/scheme-discovery", {
        method: "POST",
        token: tokenBlank,
        body: {
          query:
            "I am a 30-year-old woman from Rajasthan. I want to start a small business and need government financial assistance.",
        },
      });
      assert.strictEqual(res.status, 200);
      const d = res.data.data;
      assert.strictEqual(d.extractedCriteria.age, 30);
      assert.strictEqual(d.extractedCriteria.gender, "Female");
      assert.strictEqual(d.extractedCriteria.state, "Rajasthan");
      assert.ok(d.schemes.length > 0);
      assert.ok(
        d.schemes.some((s) =>
          (s.category || []).some((c) => ["Business", "Employment", "Women"].includes(c))
        ),
        "Expected Business/MSME/Women support schemes"
      );
    });

    await test("TEST 5: Low-income UP family needing health insurance -> healthcare schemes without fake BPL assumption", async () => {
      aiCache.clear();
      aiRoutes._rateLimiter._resetForTesting();
      const res = await api(baseUrl, "/ai/scheme-discovery", {
        method: "POST",
        token: tokenBlank,
        body: {
          query:
            "I belong to a low-income family in Uttar Pradesh and need government health insurance support.",
        },
      });
      assert.strictEqual(res.status, 200);
      const d = res.data.data;
      assert.strictEqual(d.extractedCriteria.state, "Uttar Pradesh");
      assert.strictEqual(d.extractedCriteria.isBpl, null, "Must not auto-assume BPL without card/status");
      assert.ok(d.schemes.length > 0);
      assert.ok(
        d.schemes.some((s) => (s.category || []).includes("Healthcare")),
        "Expected Healthcare schemes"
      );
      assert.ok(d.missingInformation.length > 0, "Should note missing details like Income/Age");
    });

    await test("TEST 6: Incomplete query ('I want a government scholarship.') lists missing context cleanly", async () => {
      aiCache.clear();
      aiRoutes._rateLimiter._resetForTesting();
      const res = await api(baseUrl, "/ai/scheme-discovery", {
        method: "POST",
        token: tokenBlank,
        body: { query: "I want a government scholarship." },
      });
      assert.strictEqual(res.status, 200);
      const d = res.data.data;
      assert.ok(d.schemes.length > 0);
      assert.strictEqual(d.extractedCriteria.state, null);
      assert.strictEqual(d.extractedCriteria.age, null);
      assert.ok(d.missingInformation.includes("State"));
      assert.ok(d.missingInformation.includes("Annual income"));
    });

    await test("TEST 7: Irrelevant query ('I want to learn Python programming.') returns 0 schemes in Discover & Chatbot", async () => {
      aiCache.clear();
      aiRoutes._rateLimiter._resetForTesting();

      const discRes = await api(baseUrl, "/ai/scheme-discovery", {
        method: "POST",
        token: tokenBlank,
        body: { query: "I want to learn Python programming." },
      });
      assert.strictEqual(discRes.status, 200);
      assert.strictEqual(discRes.data.data.schemes.length, 0);
      assert.strictEqual(discRes.data.data.extractedCriteria.isGovernmentSchemeQuery, false);

      const chatRes = await api(baseUrl, "/ai/chat", {
        method: "POST",
        token: tokenBlank,
        body: { message: "I want to learn Python programming." },
      });
      assert.strictEqual(chatRes.status, 200);
      assert.strictEqual(chatRes.data.data.assistantMessage.metadata.schemes.length, 0);
    });

    await test("TEST 8: Multi-turn Chatbot extracts inline Bihar boy profile & handles 'Why am I not eligible?' + 'What if my income is lower?'", async () => {
      aiRoutes._rateLimiter._resetForTesting();

      // Turn A: Inline profile in natural conversation
      const turn1 = await api(baseUrl, "/ai/chat", {
        method: "POST",
        token: tokenBlank,
        body: {
          message:
            "I am a boy from Bihar. My family income is ₹1.5 lakh and I am studying in college. What government benefits can I get?",
        },
      });
      assert.strictEqual(turn1.status, 200);
      const t1Meta = turn1.data.data.assistantMessage.metadata;
      assert.ok(t1Meta.schemes.length > 0, "Expected Bihar college student schemes in chatbot");

      // Turn B: High-income user asks about a specific income-capped scheme, then asks "Why am I not eligible?" & "What if my income is lower?"
      const richStudent = await User.create({
        fullName: "High Income Student",
        email: "rich.student.e2e@claimit.test",
        password: "Password123!",
        age: 21,
        gender: "Male",
        state: "Bihar",
        annualIncome: 9950000,
        occupation: "Student",
        category: "OBC",
        education: "Undergraduate",
      });
      const tokenRich = jwt.sign({ _id: richStudent._id }, process.env.JWT_SECRET, {
        expiresIn: "1h",
      });

      const cappedScheme = await Scheme.findOne({
        "eligibility.maxAnnualIncome": { $gt: 0, $lt: 1000000 },
        "application.status": "Active",
      }).lean();
      assert.ok(cappedScheme, "Expected an active income-capped scheme in 60 demo schemes");

      const askScheme = await api(baseUrl, "/ai/chat", {
        method: "POST",
        token: tokenRich,
        body: {
          message: `Am I eligible for ${cappedScheme.name}?`,
          schemeId: cappedScheme._id,
        },
      });
      assert.strictEqual(askScheme.status, 200);
      const convId = askScheme.data.data.conversation._id;
      assert.strictEqual(
        askScheme.data.data.assistantMessage.metadata.eligibilitySummary.eligibilityCompatibility,
        "Not Eligible"
      );

      // Follow-up 1: Why am I not eligible?
      const whyNot = await api(baseUrl, "/ai/chat", {
        method: "POST",
        token: tokenRich,
        body: {
          conversationId: convId,
          message: "Why am I not eligible?",
        },
      });
      assert.strictEqual(whyNot.status, 200);
      assert.strictEqual(
        whyNot.data.data.assistantMessage.metadata.eligibilitySummary.schemeId,
        String(cappedScheme._id),
        "Follow-up must keep active scheme context"
      );
      assert.ok(
        whyNot.data.data.assistantMessage.metadata.eligibilitySummary.unmatchedCriteria.some((u) =>
          /income/i.test(u)
        ),
        "Must surface income failure reason"
      );

      // Follow-up 2: What if my income is lower?
      const whatIf = await api(baseUrl, "/ai/chat", {
        method: "POST",
        token: tokenRich,
        body: {
          conversationId: convId,
          message: "What if my income is lower?",
        },
      });
      assert.strictEqual(whatIf.status, 200);
      assert.ok(
        /income/i.test(whatIf.data.data.assistantMessage.content) &&
          whatIf.data.data.assistantMessage.content.includes("₹"),
        "Hypothetical reply should state exact income ceiling rule from DB"
      );
    });
  } finally {
    global.fetch = origFetch;
    aiProvider.setGeneratorForTesting(null);
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }

  console.log(`\n==================================================`);
  console.log(`AI End-to-End Integration Results: ${passed} passed, ${failed} failed`);
  console.log(`==================================================\n`);

  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
