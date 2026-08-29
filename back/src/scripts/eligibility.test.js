/**
 * eligibility.test.js
 *
 * Standalone unit tests for the ClaimIt eligibility rules engine.
 * No test framework required — runs with plain Node.js.
 *
 * Run:  node back/src/scripts/eligibility.test.js
 *
 * The test file imports only the service internals, so it does NOT connect
 * to MongoDB.  All tests are pure JavaScript with no network I/O.
 */

const {
  checkSchemeEligibility,
  _internal: {
    educationRank,
    EDUCATION_HIERARCHY,
    normalizeOccupation,
    normalize,
    checkAgeRule,
    checkIncomeRule,
    checkGenderRule,
    checkStateRule,
    checkOccupationRule,
    checkCategoryRule,
    checkEducationRule,
  },
} = require("../services/eligibility.service");

// =============================================================================
// Minimal test runner
// =============================================================================

let passed = 0;
let failed = 0;

function test(description, fn) {
  try {
    fn();
    console.log(`  ✓  ${description}`);
    passed++;
  } catch (err) {
    console.error(`  ✗  ${description}`);
    console.error(`       ${err.message}`);
    failed++;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message || "Assertion failed");
}

function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(
      `${label || "assertEqual"}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    );
  }
}

// Build a minimal scheme object given just the eligibility block.
function makeScheme(eligibility) {
  return { eligibility };
}

// Build a minimal user object.
function makeUser(overrides = {}) {
  return {
    age: 25,
    gender: "Male",
    state: "Delhi",
    annualIncome: 300000,
    occupation: "Farmer",
    category: "General",
    education: "Postgraduate",
    ...overrides,
  };
}

// =============================================================================
// TEST SUITE A — Education hierarchy
// =============================================================================

console.log("\n--- TEST SUITE A: Education hierarchy ---");

test("A1: 'Postgraduate' satisfies minimum '10th Pass'", () => {
  const result = checkEducationRule(
    { education: "Postgraduate" },
    { education: ["10th Pass"] }
  );
  assert(result.pass, `Expected pass, got: ${result.reason}`);
});

test("A2: 'Undergraduate' does NOT satisfy minimum 'Postgraduate'", () => {
  const result = checkEducationRule(
    { education: "Undergraduate" },
    { education: ["Postgraduate"] }
  );
  assert(!result.pass, "Expected fail");
});

test("A3: 'Doctorate' satisfies minimum 'Undergraduate'", () => {
  const result = checkEducationRule(
    { education: "Doctorate" },
    { education: ["Undergraduate"] }
  );
  assert(result.pass, `Expected pass, got: ${result.reason}`);
});

test("A4: 'Below 10th' does NOT satisfy minimum '12th Pass'", () => {
  const result = checkEducationRule(
    { education: "Below 10th" },
    { education: ["12th Pass"] }
  );
  assert(!result.pass, "Expected fail");
});

test("A5: '12th Pass' satisfies minimum '10th Pass'", () => {
  const result = checkEducationRule(
    { education: "12th Pass" },
    { education: ["10th Pass"] }
  );
  assert(result.pass, `Expected pass, got: ${result.reason}`);
});

test("A6: 'Postgraduate' does NOT satisfy minimum 'Doctorate'", () => {
  const result = checkEducationRule(
    { education: "Postgraduate" },
    { education: ["Doctorate"] }
  );
  assert(!result.pass, "Expected fail");
});

test("A7: education = [] means no restriction (always passes)", () => {
  const result = checkEducationRule(
    { education: "Below 10th" },
    { education: [] }
  );
  assert(result.pass, `Expected pass for unrestricted, got: ${result.reason}`);
});

test("A8: missing user.education with scheme restriction returns fail", () => {
  const result = checkEducationRule(
    { education: undefined },
    { education: ["10th Pass"] }
  );
  assert(!result.pass, "Expected fail for missing user education");
});

test("A9: 'Postgraduate' satisfies minimum '12th Pass'", () => {
  const result = checkEducationRule(
    { education: "Postgraduate" },
    { education: ["12th Pass"] }
  );
  assert(result.pass, `Expected pass, got: ${result.reason}`);
});

test("A10: Same level — '10th Pass' satisfies minimum '10th Pass'", () => {
  const result = checkEducationRule(
    { education: "10th Pass" },
    { education: ["10th Pass"] }
  );
  assert(result.pass, `Expected pass (same level), got: ${result.reason}`);
});

test("A11: educationRank returns correct indices", () => {
  assertEqual(educationRank("Below 10th"), 0, "Below 10th rank");
  assertEqual(educationRank("10th Pass"), 1, "10th Pass rank");
  assertEqual(educationRank("12th Pass"), 2, "12th Pass rank");
  assertEqual(educationRank("Undergraduate"), 3, "Undergraduate rank");
  assertEqual(educationRank("Postgraduate"), 4, "Postgraduate rank");
  assertEqual(educationRank("Doctorate"), 5, "Doctorate rank");
  assertEqual(educationRank("Unknown Value"), -1, "Unknown rank");
});

// =============================================================================
// TEST SUITE B — Age
// =============================================================================

console.log("\n--- TEST SUITE B: Age ---");

test("B1: age 24 within range 18-30 → eligible", () => {
  const r = checkAgeRule({ age: 24 }, { minAge: 18, maxAge: 30 });
  assert(r.pass, r.reason);
});

test("B2: age 18 (boundary) within range 18-30 → eligible", () => {
  const r = checkAgeRule({ age: 18 }, { minAge: 18, maxAge: 30 });
  assert(r.pass, r.reason);
});

test("B3: age 30 (boundary) within range 18-30 → eligible", () => {
  const r = checkAgeRule({ age: 30 }, { minAge: 18, maxAge: 30 });
  assert(r.pass, r.reason);
});

test("B4: age 17 below minimum 18 → not eligible", () => {
  const r = checkAgeRule({ age: 17 }, { minAge: 18, maxAge: 30 });
  assert(!r.pass, "Expected fail");
});

test("B5: age 31 above maximum 30 → not eligible", () => {
  const r = checkAgeRule({ age: 31 }, { minAge: 18, maxAge: 30 });
  assert(!r.pass, "Expected fail");
});

test("B6: no age restriction → always passes", () => {
  const r = checkAgeRule({ age: 99 }, {});
  assert(r.pass, "Expected pass (no restriction)");
});

test("B7: missing user age with restriction → fail", () => {
  const r = checkAgeRule({ age: null }, { minAge: 18 });
  assert(!r.pass, "Expected fail for missing age");
});

test("B8: only minAge set, user age above it → eligible", () => {
  const r = checkAgeRule({ age: 50 }, { minAge: 18 });
  assert(r.pass, r.reason);
});

test("B9: only maxAge set, user age below it → eligible", () => {
  const r = checkAgeRule({ age: 5 }, { maxAge: 10 });
  assert(r.pass, r.reason);
});

// =============================================================================
// TEST SUITE C — Income
// =============================================================================

console.log("\n--- TEST SUITE C: Income ---");

test("C1: income 300000 <= max 500000 → eligible", () => {
  const r = checkIncomeRule({ annualIncome: 300000 }, { maxAnnualIncome: 500000 });
  assert(r.pass, r.reason);
});

test("C2: income 500000 = max 500000 (boundary) → eligible", () => {
  const r = checkIncomeRule({ annualIncome: 500000 }, { maxAnnualIncome: 500000 });
  assert(r.pass, r.reason);
});

test("C3: income 500001 > max 500000 → not eligible", () => {
  const r = checkIncomeRule({ annualIncome: 500001 }, { maxAnnualIncome: 500000 });
  assert(!r.pass, "Expected fail");
});

test("C4: no income restriction → always passes", () => {
  const r = checkIncomeRule({ annualIncome: 9999999 }, {});
  assert(r.pass, "Expected pass (no restriction)");
});

test("C5: missing user income with restriction → fail", () => {
  const r = checkIncomeRule({ annualIncome: null }, { maxAnnualIncome: 500000 });
  assert(!r.pass, "Expected fail for missing income");
});

// =============================================================================
// TEST SUITE D — State
// =============================================================================

console.log("\n--- TEST SUITE D: State ---");

test("D1: user in Delhi, scheme allows Delhi → eligible", () => {
  const r = checkStateRule({ state: "Delhi" }, { states: ["Delhi"] });
  assert(r.pass, r.reason);
});

test("D2: user in Maharashtra, scheme allows Delhi only → not eligible", () => {
  const r = checkStateRule({ state: "Maharashtra" }, { states: ["Delhi"] });
  assert(!r.pass, "Expected fail");
});

test("D3: scheme states = [] → eligible for any state", () => {
  const r = checkStateRule({ state: "Maharashtra" }, { states: [] });
  assert(r.pass, r.reason);
});

test("D4: scheme states = [] → eligible even for less common state", () => {
  const r = checkStateRule({ state: "Nagaland" }, { states: [] });
  assert(r.pass, r.reason);
});

test("D5: case-insensitive match — 'delhi' matches 'Delhi'", () => {
  const r = checkStateRule({ state: "delhi" }, { states: ["Delhi"] });
  assert(r.pass, "Expected pass with case normalization");
});

test("D6: missing user state with restriction → fail", () => {
  const r = checkStateRule({ state: "" }, { states: ["Delhi"] });
  assert(!r.pass, "Expected fail for missing state");
});

// =============================================================================
// TEST SUITE E — Occupation
// =============================================================================

console.log("\n--- TEST SUITE E: Occupation ---");

test("E1: 'Farmer' matches scheme occupation 'Farmer' → eligible", () => {
  const r = checkOccupationRule({ occupation: "Farmer" }, { occupations: ["Farmer"] });
  assert(r.pass, r.reason);
});

test("E2: 'Salaried' does NOT match scheme requiring 'Farmer' → not eligible", () => {
  const r = checkOccupationRule({ occupation: "Salaried" }, { occupations: ["Farmer"] });
  assert(!r.pass, "Expected fail");
});

test("E3: occupations = [] → eligible for any occupation", () => {
  const r = checkOccupationRule({ occupation: "Homemaker" }, { occupations: [] });
  assert(r.pass, r.reason);
});

test("E4: 'Self-employed' (profile) matches 'Self Employed' (seed) via alias", () => {
  const r = checkOccupationRule(
    { occupation: "Self-employed" },
    { occupations: ["Self Employed"] }
  );
  assert(r.pass, `Expected alias match, got: ${r.reason}`);
});

test("E5: 'Farmer' matches 'Landholding Farmer' via alias", () => {
  const r = checkOccupationRule(
    { occupation: "Farmer" },
    { occupations: ["Landholding Farmer"] }
  );
  assert(r.pass, `Expected alias match, got: ${r.reason}`);
});

test("E6: 'Unemployed' matches 'Unemployed Youth' via alias", () => {
  const r = checkOccupationRule(
    { occupation: "Unemployed" },
    { occupations: ["Unemployed Youth"] }
  );
  assert(r.pass, `Expected alias match, got: ${r.reason}`);
});

test("E7: normalizeOccupation returns canonical for known aliases", () => {
  assertEqual(normalizeOccupation("Self Employed"), "self-employed", "Self Employed alias");
  assertEqual(normalizeOccupation("self employed"), "self-employed", "lowercase alias");
  assertEqual(normalizeOccupation("Farmer"), "farmer", "farmer passthrough");
});

// =============================================================================
// TEST SUITE F — Category
// =============================================================================

console.log("\n--- TEST SUITE F: Category ---");

test("F1: 'General' matches scheme allowing General → eligible", () => {
  const r = checkCategoryRule(
    { category: "General" },
    { casteCategories: ["General", "OBC"] }
  );
  assert(r.pass, r.reason);
});

test("F2: 'EWS' does NOT match scheme allowing only SC/ST → not eligible", () => {
  const r = checkCategoryRule(
    { category: "EWS" },
    { casteCategories: ["SC", "ST"] }
  );
  assert(!r.pass, "Expected fail");
});

test("F3: casteCategories = [] → eligible for any category", () => {
  const r = checkCategoryRule({ category: "EWS" }, { casteCategories: [] });
  assert(r.pass, r.reason);
});

test("F4: case normalization — 'obc' matches 'OBC'", () => {
  const r = checkCategoryRule(
    { category: "obc" },
    { casteCategories: ["OBC", "General"] }
  );
  assert(r.pass, "Expected pass with case normalization");
});

test("F5: 'ST' matches scheme allowing SC and ST → eligible", () => {
  const r = checkCategoryRule(
    { category: "ST" },
    { casteCategories: ["SC", "ST"] }
  );
  assert(r.pass, r.reason);
});

// =============================================================================
// TEST SUITE G — Gender
// =============================================================================

console.log("\n--- TEST SUITE G: Gender ---");

test("G1: 'Female' matches scheme allowing only Female → eligible", () => {
  const r = checkGenderRule({ gender: "Female" }, { gender: ["Female"] });
  assert(r.pass, r.reason);
});

test("G2: 'Male' does NOT match scheme allowing only Female → not eligible", () => {
  const r = checkGenderRule({ gender: "Male" }, { gender: ["Female"] });
  assert(!r.pass, "Expected fail");
});

test("G3: gender = [] → eligible for any gender", () => {
  const r = checkGenderRule({ gender: "Other" }, { gender: [] });
  assert(r.pass, r.reason);
});

test("G4: 'Other' matches scheme allowing Male/Female/Other → eligible", () => {
  const r = checkGenderRule(
    { gender: "Other" },
    { gender: ["Male", "Female", "Other"] }
  );
  assert(r.pass, r.reason);
});

// =============================================================================
// TEST SUITE H — Multiple rules (all must pass)
// =============================================================================

console.log("\n--- TEST SUITE H: Multiple rules (all must pass) ---");

const complexScheme = makeScheme({
  minAge: 18,
  maxAge: 45,
  gender: ["Male", "Female", "Other"],
  states: ["Delhi", "Maharashtra"],
  occupations: ["Farmer"],
  maxAnnualIncome: 500000,
  casteCategories: ["General", "OBC"],
  education: ["10th Pass"],
});

test("H1: user satisfying ALL rules → eligible", () => {
  const user = makeUser({
    age: 25,
    gender: "Male",
    state: "Delhi",
    occupation: "Farmer",
    annualIncome: 300000,
    category: "General",
    education: "Postgraduate", // Hierarchy: satisfies "10th Pass"
  });
  const result = checkSchemeEligibility(user, complexScheme);
  assert(result.eligible, `Expected eligible, reasons: ${result.reasons.join(", ")}`);
});

test("H2: failing age → not eligible", () => {
  const user = makeUser({ age: 50 });
  const result = checkSchemeEligibility(user, complexScheme);
  assert(!result.eligible, "Expected not eligible due to age");
});

test("H3: failing income → not eligible", () => {
  const user = makeUser({ annualIncome: 600000 });
  const result = checkSchemeEligibility(user, complexScheme);
  assert(!result.eligible, "Expected not eligible due to income");
});

test("H4: failing state → not eligible", () => {
  const user = makeUser({ state: "Karnataka" });
  const result = checkSchemeEligibility(user, complexScheme);
  assert(!result.eligible, "Expected not eligible due to state");
});

test("H5: failing occupation → not eligible", () => {
  const user = makeUser({ occupation: "Salaried" });
  const result = checkSchemeEligibility(user, complexScheme);
  assert(!result.eligible, "Expected not eligible due to occupation");
});

test("H6: failing education → not eligible", () => {
  const user = makeUser({ education: "Below 10th" }); // Below required 10th Pass
  const result = checkSchemeEligibility(user, complexScheme);
  assert(!result.eligible, "Expected not eligible due to education");
});

test("H7: failing category → not eligible", () => {
  const user = makeUser({ category: "ST" }); // Not in General/OBC
  const result = checkSchemeEligibility(user, complexScheme);
  assert(!result.eligible, "Expected not eligible due to category");
});

// =============================================================================
// TEST SUITE I — Incomplete profile (getEligibleSchemes uses a separate check,
//                but we test the individual rule behavior when fields are missing)
// =============================================================================

console.log("\n--- TEST SUITE I: Missing user fields ---");

test("I1: missing user.age with age restriction → fail with clear message", () => {
  const r = checkAgeRule({ age: null }, { minAge: 18, maxAge: 30 });
  assert(!r.pass, "Expected fail");
  assert(
    r.reason.toLowerCase().includes("age"),
    `Reason should mention 'age': ${r.reason}`
  );
});

test("I2: missing user.state with state restriction → fail", () => {
  const r = checkStateRule({ state: "" }, { states: ["Delhi"] });
  assert(!r.pass, "Expected fail");
});

test("I3: missing user.education with education restriction → fail", () => {
  const r = checkEducationRule({ education: null }, { education: ["10th Pass"] });
  assert(!r.pass, "Expected fail");
});

test("I4: missing user.occupation with occupation restriction → fail", () => {
  const r = checkOccupationRule({ occupation: "" }, { occupations: ["Farmer"] });
  assert(!r.pass, "Expected fail");
});

test("I5: missing user.category with category restriction → fail", () => {
  const r = checkCategoryRule({ category: undefined }, { casteCategories: ["General"] });
  assert(!r.pass, "Expected fail");
});

// =============================================================================
// TEST SUITE J — Normalization helpers
// =============================================================================

console.log("\n--- TEST SUITE J: Normalization ---");

test("J1: normalize handles leading/trailing whitespace", () => {
  assertEqual(normalize("  Delhi  "), "delhi", "normalize whitespace");
});

test("J2: normalize handles upper-case", () => {
  assertEqual(normalize("DELHI"), "delhi", "normalize case");
});

test("J3: normalize handles non-string (returns empty string)", () => {
  assertEqual(normalize(null), "", "normalize null");
  assertEqual(normalize(undefined), "", "normalize undefined");
});

// =============================================================================
// Summary
// =============================================================================

console.log("\n" + "=".repeat(50));
console.log(`Results: ${passed} passed, ${failed} failed`);
console.log("=".repeat(50) + "\n");

if (failed > 0) {
  process.exit(1);
}
