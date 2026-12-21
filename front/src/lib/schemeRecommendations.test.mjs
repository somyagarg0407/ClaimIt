import assert from "node:assert/strict";
import {
  evaluateAvailability,
  evaluateSimplicity,
  parseBenefitMetadata,
  rankEligibleSchemes,
} from "./schemeRecommendations.js";

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓  ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  ✗  ${name}`);
    console.error(`     ${err.message}`);
    failed += 1;
  }
}

const FIXED_NOW = new Date("2026-12-20T00:00:00.000Z");

const SAMPLE_SCHEMES = [
  {
    schemeId: "sch-edu-low",
    name: "State Pre-Matric Scholarship",
    category: ["Education", "Students"],
    estimatedBenefit: "Consolidated academic allowance of ₹4,000 per annum",
    requiredDocuments: ["Aadhaar", "Income Certificate", "Marksheet"],
    application: {
      status: "Active",
      endDate: "2027-01-10T00:00:00.000Z",
      processingTime: "15-30 days",
    },
    applicableStates: ["Maharashtra"],
  },
  {
    schemeId: "sch-edu-high",
    name: "National Fellowship Grant",
    category: ["Education", "Students"],
    estimatedBenefit:
      "Fellowship grant of ₹55,000/month + HRA, Research Grant ₹2.0 Lakhs/annum, small equipment up to ₹3.0 Lakhs",
    requiredDocuments: [
      "Aadhaar",
      "Enrollment Proof",
      "Bank Passbook",
      "Caste Certificate",
      "Income Proof",
      "Recommendation",
    ],
    application: {
      status: "Active",
      endDate: null,
      processingTime: "30-45 days",
    },
    applicableStates: [],
  },
  {
    schemeId: "sch-health-cover",
    name: "Ayushman Bharat (PM-JAY)",
    category: ["Healthcare"],
    estimatedBenefit: "Health cover of up to ₹5,00,000 per family per year",
    requiredDocuments: ["Aadhaar", "Ration Card", "Family ID", "Income Certificate"],
    application: {
      status: "Active",
      endDate: "2027-12-31T00:00:00.000Z",
      processingTime: "7-15 days",
    },
    applicableStates: [],
  },
  {
    schemeId: "sch-loan-high",
    name: "Youth Enterprise Loan Scheme",
    category: ["Business", "Employment"],
    estimatedBenefit: "Term loan up to ₹50.00 Lakhs @ 4% p.a.",
    requiredDocuments: [
      "Aadhaar",
      "PAN",
      "Project Report",
      "Bank Statement",
      "GST",
      "Udyam",
      "Address Proof",
      "Quotation",
    ],
    application: {
      status: "Active",
      endDate: "2027-03-31T00:00:00.000Z",
      processingTime: "45-60 days",
    },
    applicableStates: [],
  },
  {
    schemeId: "sch-health-state",
    name: "Maharashtra Arogya Sahayata",
    category: ["Healthcare"],
    estimatedBenefit: "Direct cash financial assistance up to ₹1,50,000 for surgery",
    requiredDocuments: ["Aadhaar", "Domicile"],
    application: {
      status: "Active",
      endDate: null,
      processingTime: "5 days",
    },
    applicableStates: ["Maharashtra"],
  },
  {
    schemeId: "sch-missing-meta",
    name: "Basic Welfare Toolkit",
    category: [],
    estimatedBenefit: "Free sewing machine and toolkit",
    requiredDocuments: [],
    application: null,
    applicableStates: [],
  },
];

console.log("\n--- Smart Scheme Recommendations Unit Tests ---");

test("1. Financial Priority ranks comparable direct financial benefits above non-comparable and loan limits", () => {
  const res = rankEligibleSchemes({
    schemes: SAMPLE_SCHEMES,
    priorities: ["financial_benefits"],
    topN: "all",
    now: FIXED_NOW,
  });

  const topThreeIds = res.recommendations.slice(0, 3).map((s) => s.schemeId);
  assert(topThreeIds.includes("sch-edu-high"), "Expected National Fellowship Grant in top 3");
  assert(topThreeIds.includes("sch-health-state"), "Expected Maharashtra Arogya Sahayata in top 3");

  const loanIndex = res.recommendations.findIndex((s) => s.schemeId === "sch-loan-high");
  const highGrantIndex = res.recommendations.findIndex((s) => s.schemeId === "sch-edu-high");
  assert(highGrantIndex < loanIndex, "Direct grant must rank above pure loan limit");

  const toolkitIndex = res.recommendations.findIndex((s) => s.schemeId === "sch-missing-meta");
  assert.equal(toolkitIndex, res.recommendations.length - 1, "Non-comparable in-kind benefit must rank last");
});

test("2. Category Priority ranks matching Education schemes at the top", () => {
  const res = rankEligibleSchemes({
    schemes: SAMPLE_SCHEMES,
    priorities: ["category:Education"],
    topN: "all",
    now: FIXED_NOW,
  });

  const topTwoCats = res.recommendations.slice(0, 2).map((s) => s.schemeId);
  assert(topTwoCats.includes("sch-edu-low"));
  assert(topTwoCats.includes("sch-edu-high"));
  assert(res.recommendations[0].recommendationMeta.recommendationReasons.some((r) => r.includes("Education")));
});

test("3. Multiple Priorities respect user ordering (Healthcare > Financial Benefits > Currently Open)", () => {
  const res = rankEligibleSchemes({
    schemes: SAMPLE_SCHEMES,
    priorities: ["category:Healthcare", "financial_benefits", "currently_open"],
    topN: 3,
    now: FIXED_NOW,
  });

  assert.equal(res.recommendations.length, 3);
  assert(res.recommendations[0].category.includes("Healthcare"));
  assert(res.recommendations[1].category.includes("Healthcare"));
});

test("4. Different Users with identical eligible list get different rankings based on priority order", () => {
  const sharedPool = [
    {
      schemeId: "sch-health-modest",
      name: "Maternal Annual Support",
      category: ["Healthcare"],
      estimatedBenefit: "Annual support of ₹1,400 per annum",
      application: { status: "Active" },
    },
    {
      schemeId: "sch-edu-large",
      name: "Higher Education Grant",
      category: ["Education"],
      estimatedBenefit: "Scholarship grant of ₹2,00,000 per annum",
      application: { status: "Active" },
    },
  ];

  const userARes = rankEligibleSchemes({
    schemes: sharedPool,
    priorities: ["category:Healthcare", "financial_benefits"],
    topN: "all",
    now: FIXED_NOW,
  });

  const userBRes = rankEligibleSchemes({
    schemes: sharedPool,
    priorities: ["financial_benefits", "category:Healthcare"],
    topN: "all",
    now: FIXED_NOW,
  });

  assert.equal(userARes.recommendations[0].schemeId, "sch-health-modest");
  assert.equal(userBRes.recommendations[0].schemeId, "sch-edu-large");
});

test("5. Ineligible schemes (eligible: false) never enter recommendations", () => {
  const mixed = [
    ...SAMPLE_SCHEMES,
    {
      schemeId: "sch-ineligible",
      name: "AAA Ineligible Super Grant",
      category: ["Education"],
      estimatedBenefit: "₹99,00,000 grant",
      eligible: false,
      application: { status: "Active" },
    },
  ];

  const res = rankEligibleSchemes({
    schemes: mixed,
    priorities: ["financial_benefits", "category:Education"],
    topN: "all",
    now: FIXED_NOW,
  });

  assert.equal(res.totalEligible, SAMPLE_SCHEMES.length);
  assert(!res.recommendations.some((s) => s.schemeId === "sch-ineligible"));
});

test("6. Missing metadata does not crash, fabricate deadlines, or classify unknown status as open", () => {
  const missingScheme = SAMPLE_SCHEMES.find((s) => s.schemeId === "sch-missing-meta");
  const avail = evaluateAvailability(missingScheme, FIXED_NOW);
  assert.equal(avail.status, "Unknown");
  assert.equal(avail.isConfirmedOpen, false);
  assert.equal(avail.isAnytimeOpen, false);
  assert.equal(avail.hasKnownDeadline, false);

  const simplicity = evaluateSimplicity(missingScheme);
  assert.equal(simplicity.hasSufficientData, false);
  assert.equal(simplicity.score, 0);

  const benefit = parseBenefitMetadata(missingScheme.estimatedBenefit);
  assert.equal(benefit.modality, "non_comparable");
  assert.equal(benefit.amount, null);

  const res = rankEligibleSchemes({
    schemes: [missingScheme],
    priorities: ["currently_open", "approaching_deadlines", "easy_application", "financial_benefits"],
    topN: 5,
    now: FIXED_NOW,
  });
  assert.equal(res.recommendations.length, 1);
  assert.equal(res.recommendations[0].recommendationMeta.score, 0);
});

test("7. Top N options (Top 3, Top 5, Top 10 capped at available, All) return exact counts", () => {
  const top3 = rankEligibleSchemes({ schemes: SAMPLE_SCHEMES, priorities: ["currently_open"], topN: 3, now: FIXED_NOW });
  assert.equal(top3.returnedCount, 3);

  const top5 = rankEligibleSchemes({ schemes: SAMPLE_SCHEMES, priorities: ["currently_open"], topN: 5, now: FIXED_NOW });
  assert.equal(top5.returnedCount, 5);

  const top10 = rankEligibleSchemes({ schemes: SAMPLE_SCHEMES, priorities: ["currently_open"], topN: 10, now: FIXED_NOW });
  assert.equal(top10.returnedCount, SAMPLE_SCHEMES.length);

  const all = rankEligibleSchemes({ schemes: SAMPLE_SCHEMES, priorities: ["currently_open"], topN: "all", now: FIXED_NOW });
  assert.equal(all.returnedCount, SAMPLE_SCHEMES.length);
});

test("8. No preferences selected sets hasPreferences=false without fabricating personalized score", () => {
  const res = rankEligibleSchemes({
    schemes: SAMPLE_SCHEMES,
    userProfile: { state: "Maharashtra" },
    priorities: [],
    topN: 5,
    now: FIXED_NOW,
  });

  assert.equal(res.hasPreferences, false);
  assert(res.recommendations.every((s) => s.recommendationMeta.score === 0));
});

test("9. Identical scores produce deterministic tie-breaking across repeated runs", () => {
  const ties = [
    { schemeId: "id-2", name: "Zeta Scheme", category: ["Education"], application: { status: "Active" } },
    { schemeId: "id-1", name: "Alpha Scheme", category: ["Education"], application: { status: "Active" } },
  ];

  const r1 = rankEligibleSchemes({ schemes: ties, priorities: ["category:Education"], topN: "all", now: FIXED_NOW });
  const r2 = rankEligibleSchemes({ schemes: ties, priorities: ["category:Education"], topN: "all", now: FIXED_NOW });

  assert.deepEqual(
    r1.recommendations.map((s) => s.schemeId),
    ["id-1", "id-2"]
  );
  assert.deepEqual(
    r1.recommendations.map((s) => s.schemeId),
    r2.recommendations.map((s) => s.schemeId)
  );
});

test("10. Approaching Deadlines prioritizes earlier valid closing dates and ignores missing endDates", () => {
  const res = rankEligibleSchemes({
    schemes: SAMPLE_SCHEMES,
    priorities: ["approaching_deadlines"],
    topN: 3,
    now: FIXED_NOW,
  });

  assert.equal(res.recommendations[0].schemeId, "sch-edu-low", "2027-01-10 closes soonest");
  assert.equal(res.recommendations[1].schemeId, "sch-loan-high", "2027-03-31 closes second");
  assert.equal(res.recommendations[2].schemeId, "sch-health-cover", "2027-12-31 closes third");
});

test("11. State-Specific priority boosts state schemes without excluding central schemes", () => {
  const res = rankEligibleSchemes({
    schemes: SAMPLE_SCHEMES,
    userProfile: { state: "Maharashtra" },
    priorities: ["state_specific"],
    topN: "all",
    now: FIXED_NOW,
  });

  assert.equal(res.totalEligible, SAMPLE_SCHEMES.length);
  const topTwoStates = res.recommendations.slice(0, 2).map((s) => s.schemeId);
  assert(topTwoStates.includes("sch-edu-low"));
  assert(topTwoStates.includes("sch-health-state"));
});

test("12. Deduplicates duplicate scheme IDs and handles zero eligible schemes safely", () => {
  const duped = [SAMPLE_SCHEMES[0], SAMPLE_SCHEMES[0], SAMPLE_SCHEMES[2]];
  const dedupedRes = rankEligibleSchemes({
    schemes: duped,
    priorities: ["category:Education"],
    topN: 5,
    now: FIXED_NOW,
  });
  assert.equal(dedupedRes.totalEligible, 2);

  const emptyRes = rankEligibleSchemes({
    schemes: [],
    priorities: ["financial_benefits"],
    topN: 5,
    now: FIXED_NOW,
  });
  assert.equal(emptyRes.totalEligible, 0);
  assert.deepEqual(emptyRes.recommendations, []);
});

test("13. Monthly vs Annual benefits (₹5,000/month vs ₹50,000/year) are NOT ranked by raw numeric comparison, and clause cadences stay accurate", () => {
  const fellowshipMeta = parseBenefitMetadata(
    "Fellowship of ₹55,000/month + HRA, Research Grant ₹2.0 Lakhs/annum, small equipment up to ₹3.0 Lakhs"
  );
  assert.notEqual(
    fellowshipMeta.cadence === "monthly" && fellowshipMeta.amount === 300000,
    true,
    "Must never attach /month cadence to equipment cap ₹3,00,000"
  );

  const mixedCadence = [
    {
      schemeId: "annual-50k",
      name: "Beta Annual Scholarship",
      category: ["Education"],
      estimatedBenefit: "Scholarship of ₹50,000/year",
      application: { status: "Active" },
    },
    {
      schemeId: "monthly-5k",
      name: "Alpha Monthly Stipend",
      category: ["Education"],
      estimatedBenefit: "Stipend of ₹5,000/month",
      application: { status: "Active" },
    },
  ];

  const res = rankEligibleSchemes({
    schemes: mixedCadence,
    priorities: ["financial_benefits"],
    topN: "all",
    now: FIXED_NOW,
  });

  assert.equal(res.hasMixedFinancialTypes, true);
  assert.equal(
    res.recommendations[0].recommendationMeta.score,
    res.recommendations[1].recommendationMeta.score,
    "Sole ₹5,000/month and sole ₹50,000/year must not be falsely ranked by raw numeric amount"
  );
  assert.equal(res.recommendations[0].schemeId, "monthly-5k", "Tie-broken deterministically by alphabetical name");
});

console.log(`\nResults: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
