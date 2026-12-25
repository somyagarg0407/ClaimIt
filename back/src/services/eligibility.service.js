const Scheme = require("../models/Scheme.model");
const User = require("../models/User.model");

// =============================================================================
// NORMALIZATION HELPERS
//
// These small utilities protect against harmless formatting differences such as
// extra whitespace or inconsistent casing.  They use explicit comparison — NOT
// fuzzy matching, string similarity, or AI.
// =============================================================================

/*
  Normalize a string for comparison: trim whitespace, collapse to lower-case.
  Used for gender, state, occupation, and category checks.
*/
const normalize = (str) => (typeof str === "string" ? str.trim().toLowerCase() : "");

/*
  Return true when the user's value (after normalization) appears in the
  scheme's allowed-values array (also normalized).

  Empty allowed-values array means "no restriction" — caller must check that
  separately before calling this function.
*/
const normalizedIncludes = (allowedValues, userValue) => {
  const normalizedUser = normalize(userValue);
  return allowedValues.some((v) => normalize(v) === normalizedUser);
};

// =============================================================================
// EDUCATION HIERARCHY
//
// Education is treated as an ORDERED minimum-qualification level.
//
// When a scheme lists education = ["10th Pass"], that means the applicant must
// have AT LEAST a 10th-pass qualification — so Postgraduate, Undergraduate, etc.
// all satisfy the requirement.
//
// If a scheme lists MULTIPLE education levels (e.g. ["10th Pass", "12th Pass"]),
// the user satisfies the check if their education level is >= the LOWEST level
// listed.  This covers the common case where schemes enumerate several tiers.
//
// LIMITATION: This model cannot represent "currently enrolled in class 10" or
// "only diploma holders" — that would require additional schema fields.
// =============================================================================

/*
  Canonical ordered list from least to most qualified.
  Must match the EDUCATION_OPTIONS in Profile.jsx exactly.
*/
const EDUCATION_HIERARCHY = [
  "Below 10th",
  "10th Pass",
  "12th Pass",
  "Undergraduate",
  "Postgraduate",
  "Doctorate",
];

/*
  Return the numeric rank for a given education string (case/whitespace-insensitive).
  Returns -1 if the value is not in the hierarchy.
*/
const educationRank = (educationStr) => {
  const normalizedInput = normalize(educationStr);
  const idx = EDUCATION_HIERARCHY.findIndex(
    (level) => normalize(level) === normalizedInput
  );
  return idx; // -1 if not found
};

// =============================================================================
// OCCUPATION NORMALIZATION MAP
//
// The seed data and Profile UI use slightly different strings for some concepts.
// Rather than changing the database or requiring every future scheme to match
// the Profile UI labels exactly, we map known aliases to their canonical Profile
// value so the eligibility check can compare apples to apples.
//
// Only add mappings where there is an INTENTIONAL semantic equivalence.
// Do NOT add mappings that change the meaning of the occupation.
// =============================================================================

/*
  Maps seed-data occupation values -> canonical Profile.jsx / FilterPanel values.

  Keys are the values that may appear in scheme.eligibility.occupations.
  Values are the canonical string stored on user.occupation.
*/
const OCCUPATION_ALIASES = {
  // "Self Employed" (seed) == "Self-employed" (profile UI)
  "self employed": "self-employed",

  // "Unemployed Youth" (seed) -- nearest match in profile options is "Unemployed"
  "unemployed youth": "unemployed",

  // "Landholding Farmer" (seed) -- "Farmer" is the profile option
  "landholding farmer": "farmer",

  // Worker types not in the profile dropdown; they can only match if the user
  // selected "Self-employed" or another profile option — so we deliberately
  // leave "Unorganized Sector Worker", "Migrant Worker", "Gig Worker",
  // "Small Business Owner", "Entrepreneur", "Street Vendor" unmapped.
  // That means a user with a profile occupation of "Salaried" or "Farmer"
  // will correctly NOT match a scheme that requires "Unorganized Sector Worker".
};

/*
  Normalize an occupation string: trim, lower-case, then look it up in the
  alias map and return the canonical form if found, otherwise return the
  trimmed-lower-cased value.
*/
const normalizeOccupation = (str) => {
  const lower = normalize(str);
  return OCCUPATION_ALIASES[lower] || lower;
};

// =============================================================================
// INDIVIDUAL RULE FUNCTIONS
//
// Each rule function receives (user, eligibility) and returns:
//   { pass: true,  reason: "..." }   — requirement satisfied
//   { pass: false, reason: "..." }   — requirement not met
//   { pass: true,  reason: null  }   — requirement does not apply (unrestricted)
//
// Using null for the reason when a rule doesn't apply lets us keep the
// reasons list clean — we only surface reasons that are actually relevant.
// =============================================================================

/*
  AGE RULE
  --------
  Eligible when user.age >= minAge AND user.age <= maxAge.
  Either bound may be absent (means no restriction on that side).
  If the scheme has any age restriction, age must be present on the user.
*/
const checkAgeRule = (user, eligibility) => {
  const hasMin = eligibility.minAge !== undefined && eligibility.minAge !== null;
  const hasMax = eligibility.maxAge !== undefined && eligibility.maxAge !== null;

  if (!hasMin && !hasMax) {
    // No age restriction on this scheme.
    return { pass: true, reason: null };
  }

  // User must have provided their age when the scheme has any age restriction.
  if (user.age === undefined || user.age === null) {
    return { pass: false, reason: "Age is required to determine eligibility." };
  }

  if (hasMin && user.age < eligibility.minAge) {
    return {
      pass: false,
      reason: `Your age must be at least ${eligibility.minAge} years.`,
    };
  }

  if (hasMax && user.age > eligibility.maxAge) {
    return {
      pass: false,
      reason: `Your age must not exceed ${eligibility.maxAge} years.`,
    };
  }

  return { pass: true, reason: "Your age is within the eligible range." };
};

/*
  INCOME RULE
  -----------
  user.annualIncome <= scheme.maxAnnualIncome.
  If maxAnnualIncome is absent/null, there is no income restriction.
*/
const checkIncomeRule = (user, eligibility) => {
  if (eligibility.maxAnnualIncome === undefined || eligibility.maxAnnualIncome === null) {
    // No income restriction on this scheme.
    return { pass: true, reason: null };
  }

  if (user.annualIncome === undefined || user.annualIncome === null) {
    return { pass: false, reason: "Annual income is required to determine eligibility." };
  }

  if (user.annualIncome > eligibility.maxAnnualIncome) {
    return {
      pass: false,
      reason: `Your annual income exceeds the scheme limit of ₹${eligibility.maxAnnualIncome.toLocaleString("en-IN")}.`,
    };
  }

  return { pass: true, reason: "Your annual income is within the eligible limit." };
};

/*
  GENDER RULE
  -----------
  If the scheme's gender array is empty, any gender is accepted.
  Otherwise the user's gender must appear in the allowed list (case/whitespace normalized).
*/
const checkGenderRule = (user, eligibility) => {
  if (!eligibility.gender || eligibility.gender.length === 0) {
    // No gender restriction.
    return { pass: true, reason: null };
  }

  if (!user.gender) {
    return { pass: false, reason: "Gender is required to determine eligibility." };
  }

  if (!normalizedIncludes(eligibility.gender, user.gender)) {
    return {
      pass: false,
      reason: "Your gender does not meet the scheme's eligibility criteria.",
    };
  }

  return { pass: true, reason: "Your gender meets the scheme's eligibility criteria." };
};

/*
  STATE RULE
  ----------
  Empty states array means the scheme is available in all states.
  Otherwise the user's state must be in the allowed list.
*/
const checkStateRule = (user, eligibility) => {
  if (!eligibility.states || eligibility.states.length === 0) {
    return { pass: true, reason: "The scheme is available across all states." };
  }

  if (!user.state) {
    return { pass: false, reason: "State is required to determine eligibility." };
  }

  if (!normalizedIncludes(eligibility.states, user.state)) {
    return { pass: false, reason: "The scheme is not available in your state." };
  }

  return { pass: true, reason: "The scheme is available in your state." };
};

/*
  OCCUPATION RULE
  ---------------
  Empty occupations array means any occupation is accepted.
  Otherwise the user's occupation must match — with alias normalization applied
  to both sides so "Self Employed" (seed) matches "Self-employed" (profile).
*/
const checkOccupationRule = (user, eligibility) => {
  if (!eligibility.occupations || eligibility.occupations.length === 0) {
    return { pass: true, reason: null };
  }

  if (!user.occupation) {
    return { pass: false, reason: "Occupation is required to determine eligibility." };
  }

  const normalizedUser = normalizeOccupation(user.occupation);
  const matches = eligibility.occupations.some(
    (o) => normalizeOccupation(o) === normalizedUser
  );

  if (!matches) {
    return {
      pass: false,
      reason: "Your occupation does not meet the scheme's eligibility criteria.",
    };
  }

  return { pass: true, reason: "Your occupation meets the scheme's eligibility criteria." };
};

/*
  CATEGORY / CASTE RULE
  ----------------------
  Empty casteCategories means the scheme is open to all categories.
  Otherwise the user's category must appear in the allowed list.
*/
const checkCategoryRule = (user, eligibility) => {
  if (!eligibility.casteCategories || eligibility.casteCategories.length === 0) {
    return { pass: true, reason: null };
  }

  if (!user.category) {
    return { pass: false, reason: "Category is required to determine eligibility." };
  }

  if (!normalizedIncludes(eligibility.casteCategories, user.category)) {
    return {
      pass: false,
      reason: "Your category does not meet the scheme's eligibility criteria.",
    };
  }

  return { pass: true, reason: "Your category is eligible for this scheme." };
};

/*
  EDUCATION RULE
  --------------
  Empty education array means no education restriction.

  When restrictions are present, education is treated as a MINIMUM QUALIFICATION
  level using the EDUCATION_HIERARCHY ordering defined above.

  The scheme's education array is interpreted as: "user must hold at least the
  LOWEST qualification listed."  The user passes if their rank >= that minimum.

  Example:
    scheme.education = ["10th Pass"]  →  minimum rank = 1
    user.education   = "Postgraduate" →  user rank = 4
    4 >= 1  →  eligible

  If the scheme lists a value not in the hierarchy, we fall back to exact
  normalized matching so unknown values are not silently ignored.
*/
const checkEducationRule = (user, eligibility) => {
  if (!eligibility.education || eligibility.education.length === 0) {
    return { pass: true, reason: null };
  }

  if (!user.education) {
    return { pass: false, reason: "Education level is required to determine eligibility." };
  }

  const userRank = educationRank(user.education);

  // Find the minimum rank among all values the scheme lists.
  // A rank of -1 means the value is outside the hierarchy.
  const schemeRanks = eligibility.education.map(educationRank);
  const validSchemeRanks = schemeRanks.filter((r) => r !== -1);

  if (validSchemeRanks.length === 0) {
    /*
      All scheme education values are outside the standard hierarchy.
      Fall back to exact normalized matching so that unusual values
      (e.g. "Diploma") are not silently passed.
    */
    const exactMatch = normalizedIncludes(eligibility.education, user.education);
    if (!exactMatch) {
      return {
        pass: false,
        reason: "Your education level does not meet the scheme's requirements.",
      };
    }
    return { pass: true, reason: "Your education level meets the scheme's requirements." };
  }

  if (userRank === -1) {
    /*
      User's education value is not in the hierarchy.
      Fall back to exact normalized matching.
    */
    const exactMatch = normalizedIncludes(eligibility.education, user.education);
    if (!exactMatch) {
      return {
        pass: false,
        reason: "Your education level does not meet the scheme's requirements.",
      };
    }
    return { pass: true, reason: "Your education level meets the scheme's requirements." };
  }

  // Both the user and scheme use hierarchy values — compare ranks.
  const minimumRequired = Math.min(...validSchemeRanks);

  if (userRank < minimumRequired) {
    const requiredLevelName = EDUCATION_HIERARCHY[minimumRequired];
    return {
      pass: false,
      reason: `The scheme requires at least ${requiredLevelName} qualification.`,
    };
  }

  return {
    pass: true,
    reason: "Your education level meets the minimum requirement.",
  };
};

// =============================================================================
// STRUCTURED ADVANCED ELIGIBILITY RULES
//
// Evaluates typed scheme eligibility fields introduced from scheme research:
// excludedStates, minAnnualIncome, ruralUrban, bplRequired, disabilityCriteria,
// minorityCriteria, landOwnership, incomeBasis / incomeTiers, exclusions,
// orBranches, and additionalConditions / unverifiedConditions.
// =============================================================================

const checkExcludedStatesRule = (user, eligibility) => {
  if (!Array.isArray(eligibility.excludedStates) || eligibility.excludedStates.length === 0) {
    return { pass: true, reason: null, missing: false };
  }
  if (!user.state || String(user.state).trim() === "") {
    return { pass: true, reason: null, missing: true, missingField: "State of residence" };
  }
  if (normalizedIncludes(eligibility.excludedStates, user.state)) {
    return {
      pass: false,
      reason: `This scheme is not available in ${user.state} (excluded state).`,
      missing: false,
    };
  }
  return {
    pass: true,
    reason: "Your state is not in the excluded states list.",
    missing: false,
  };
};

const checkMinIncomeRule = (user, eligibility) => {
  if (eligibility.minAnnualIncome === undefined || eligibility.minAnnualIncome === null) {
    return { pass: true, reason: null, missing: false };
  }
  if (user.annualIncome === undefined || user.annualIncome === null) {
    return { pass: true, reason: null, missing: true, missingField: "Annual income" };
  }
  if (user.annualIncome < eligibility.minAnnualIncome) {
    return {
      pass: false,
      reason: `Your annual income is below the scheme's minimum requirement of ₹${Number(
        eligibility.minAnnualIncome
      ).toLocaleString("en-IN")}.`,
      missing: false,
    };
  }
  return {
    pass: true,
    reason: "Your annual income meets the minimum threshold.",
    missing: false,
  };
};

const checkRuralUrbanRule = (user, eligibility) => {
  const reqArea = eligibility.ruralUrban;
  if (!reqArea || normalize(reqArea) === "both") {
    return { pass: true, reason: null, missing: false };
  }
  if (!user.residenceType || String(user.residenceType).trim() === "") {
    return {
      pass: true,
      reason: null,
      missing: true,
      missingField: "Residence area (Rural/Urban)",
      verificationNote: `Applies only to ${reqArea} households — confirm your residence area.`,
    };
  }
  if (normalize(user.residenceType) !== normalize(reqArea)) {
    return {
      pass: false,
      reason: `This scheme applies only to ${reqArea} households, whereas your profile lists ${user.residenceType}.`,
      missing: false,
    };
  }
  return {
    pass: true,
    reason: `Your ${user.residenceType} residence matches the scheme's area requirement.`,
    missing: false,
  };
};

const checkBplRule = (user, eligibility) => {
  if (eligibility.bplRequired !== true) {
    return { pass: true, reason: null, missing: false };
  }
  if (user.isBpl === undefined || user.isBpl === null) {
    return {
      pass: true,
      reason: null,
      missing: true,
      missingField: "BPL cardholder status",
      verificationNote:
        "Requires valid BPL (Below Poverty Line) Ration Card or household poverty verification.",
    };
  }
  if (user.isBpl === false) {
    return {
      pass: false,
      reason: "This scheme requires Below Poverty Line (BPL) household status.",
      missing: false,
    };
  }
  return {
    pass: true,
    reason: "Profile indicates BPL household status (verify BPL card at application).",
    missing: false,
  };
};

const checkDisabilityRule = (user, eligibility) => {
  const dc = eligibility.disabilityCriteria;
  if (!dc || dc.required !== true) {
    return { pass: true, reason: null, missing: false };
  }
  if (user.hasDisability === undefined || user.hasDisability === null) {
    return {
      pass: true,
      reason: null,
      missing: true,
      missingField: "Disability status",
      verificationNote:
        dc.description || "Requires valid UDID or certified disability documentation.",
    };
  }
  if (user.hasDisability === false) {
    return {
      pass: false,
      reason: "This scheme requires certified disability eligibility.",
      missing: false,
    };
  }
  if (dc.minPercentage !== undefined && dc.minPercentage !== null) {
    if (user.disabilityPercentage === undefined || user.disabilityPercentage === null) {
      return {
        pass: true,
        reason: null,
        missing: true,
        missingField: `Disability percentage (minimum ${dc.minPercentage}% required)`,
        verificationNote: `Requires at least ${dc.minPercentage}% certified disability.`,
      };
    }
    if (user.disabilityPercentage < dc.minPercentage) {
      return {
        pass: false,
        reason: `Scheme requires at least ${dc.minPercentage}% disability (profile lists ${user.disabilityPercentage}%).`,
        missing: false,
      };
    }
    return {
      pass: true,
      reason: `Meets disability threshold (${user.disabilityPercentage}% >= ${dc.minPercentage}%).`,
      missing: false,
    };
  }
  return {
    pass: true,
    reason: "Matches disability requirement (valid UDID/medical certificate still required).",
    missing: false,
  };
};

const checkMinorityRule = (user, eligibility) => {
  const mc = eligibility.minorityCriteria;
  if (!mc || mc.required !== true) {
    return { pass: true, reason: null, missing: false };
  }
  const userIsMinorityByCategory = normalize(user.category) === "minority";
  if (user.isMinority === undefined && !userIsMinorityByCategory && !user.category) {
    return {
      pass: true,
      reason: null,
      missing: true,
      missingField: "Minority community status",
      verificationNote:
        mc.description || "Requires notified minority community status verification.",
    };
  }
  if (user.isMinority === false && !userIsMinorityByCategory) {
    return {
      pass: false,
      reason: "This scheme is restricted to notified minority community applicants.",
      missing: false,
    };
  }
  if (user.isMinority === true || userIsMinorityByCategory) {
    return {
      pass: true,
      reason: "Matches notified minority community criterion.",
      missing: false,
    };
  }
  return {
    pass: true,
    reason: null,
    missing: true,
    missingField: "Minority community status",
    verificationNote:
      mc.description || "Requires notified minority community status verification.",
  };
};

const checkIncomeTiersRule = (user, eligibility) => {
  if (!Array.isArray(eligibility.incomeTiers) || eligibility.incomeTiers.length === 0) {
    return { pass: true, tierLabel: null, reason: null };
  }
  if (user.annualIncome === undefined || user.annualIncome === null) {
    return { pass: true, tierLabel: null, reason: null };
  }

  const matchedTier = eligibility.incomeTiers.find((t) => {
    const aboveMin =
      t.minAnnualIncome === undefined ||
      t.minAnnualIncome === null ||
      user.annualIncome >= t.minAnnualIncome;
    const belowMax =
      t.maxAnnualIncome === undefined ||
      t.maxAnnualIncome === null ||
      user.annualIncome <= t.maxAnnualIncome;
    return aboveMin && belowMax;
  });

  if (matchedTier) {
    return {
      pass: true,
      tierLabel: matchedTier.label || null,
      reason: `Income fits the ${matchedTier.label || "eligible"} tier${
        matchedTier.description ? ` (${matchedTier.description})` : ""
      }.`,
    };
  }

  const maxAcrossTiers = Math.max(
    ...eligibility.incomeTiers
      .map((t) => t.maxAnnualIncome)
      .filter((v) => typeof v === "number")
  );
  if (Number.isFinite(maxAcrossTiers) && user.annualIncome > maxAcrossTiers) {
    return {
      pass: false,
      tierLabel: null,
      reason: `Annual income exceeds all scheme income tiers (max ₹${maxAcrossTiers.toLocaleString(
        "en-IN"
      )}).`,
    };
  }

  return { pass: true, tierLabel: null, reason: null };
};

const evaluateSingleBranchConditions = (user, cond = {}) => {
  const checks = [
    checkAgeRule(user, cond),
    checkIncomeRule(user, cond),
    checkMinIncomeRule(user, cond),
    checkGenderRule(user, cond),
    checkStateRule(user, cond),
    checkExcludedStatesRule(user, cond),
    checkOccupationRule(user, cond),
    checkCategoryRule(user, cond),
    checkEducationRule(user, cond),
  ];

  const missingCheck = checks.find(
    (c) => !c.pass && typeof c.reason === "string" && /is required/i.test(c.reason)
  );
  const definiteFail = checks.find(
    (c) => !c.pass && !(typeof c.reason === "string" && /is required/i.test(c.reason))
  );

  if (definiteFail) {
    return { status: "fail", reason: definiteFail.reason };
  }
  if (missingCheck) {
    return { status: "missing", reason: missingCheck.reason };
  }
  return {
    status: "pass",
    reasons: checks.map((c) => c.reason).filter(Boolean),
  };
};

const checkOrBranchesRule = (user, eligibility) => {
  if (!Array.isArray(eligibility.orBranches) || eligibility.orBranches.length === 0) {
    return { status: "none" };
  }

  const branchResults = eligibility.orBranches.map((branch) => ({
    label: branch.label || "Alternative eligibility path",
    ...evaluateSingleBranchConditions(user, branch.conditions || {}),
  }));

  const passing = branchResults.find((b) => b.status === "pass");
  if (passing) {
    return {
      status: "pass",
      reason: `Satisfies alternative eligibility branch: ${passing.label}.`,
    };
  }

  const allFailed = branchResults.every((b) => b.status === "fail");
  if (allFailed) {
    const labels = branchResults.map((b) => b.label).join(" OR ");
    return {
      status: "fail",
      reason: `Does not satisfy any alternative eligibility branch (${labels}).`,
    };
  }

  return {
    status: "unverified",
    reason: `Has multiple OR-based qualifying criteria (${branchResults
      .map((b) => b.label)
      .join(" / ")}) requiring official verification.`,
  };
};

// =============================================================================
// MAIN ELIGIBILITY CHECKER
//
// Runs canonical + definite structured rules in sequence. Preserves existing
// { eligible: boolean, reasons: string[] } return shape.
// =============================================================================

const checkSchemeEligibility = (user, scheme) => {
  const e = scheme.eligibility || {};
  const reasons = [];

  const rules = [
    checkAgeRule(user, e),
    checkIncomeRule(user, e),
    checkMinIncomeRule(user, e),
    checkGenderRule(user, e),
    checkStateRule(user, e),
    checkExcludedStatesRule(user, e),
    checkOccupationRule(user, e),
    checkCategoryRule(user, e),
    checkEducationRule(user, e),
  ];

  // Enforce optional structured restrictions only when the user actually supplied the attribute
  const optionalGuards = [
    checkRuralUrbanRule(user, e),
    checkBplRule(user, e),
    checkDisabilityRule(user, e),
    checkMinorityRule(user, e),
  ];

  for (const result of [...rules, ...optionalGuards]) {
    if (!result.pass) {
      return { eligible: false, reasons: [result.reason] };
    }
    if (result.reason !== null) {
      reasons.push(result.reason);
    }
  }

  const orOutcome = checkOrBranchesRule(user, e);
  if (orOutcome.status === "fail") {
    return { eligible: false, reasons: [orOutcome.reason] };
  }
  if (orOutcome.status === "pass" && orOutcome.reason) {
    reasons.push(orOutcome.reason);
  }

  return { eligible: true, reasons };
};

// =============================================================================
// DETAILED ELIGIBILITY EVALUATOR (Used by AI Discovery, Explainer, & Insights)
//
// Returns full structured diagnosis using exact categories:
//   Eligible | Potentially Eligible | Not Eligible | Insufficient Information
// =============================================================================

const evaluateDetailedEligibility = (
  profile = {},
  scheme = {},
  { manualVerificationConditions = [] } = {}
) => {
  const e = scheme?.eligibility || {};
  const matchedCriteria = [];
  const failedCriteria = [];
  const missingInformation = [];
  const importantConditions = [];
  const unverifiedConditions = [];
  const officialVerificationRequirements = [];

  const pushMissing = (label) => {
    if (label && !missingInformation.includes(label)) {
      missingInformation.push(label);
    }
  };
  const pushUnverified = (msg) => {
    if (msg && !unverifiedConditions.includes(msg)) {
      unverifiedConditions.push(msg);
    }
    if (msg && !officialVerificationRequirements.includes(msg)) {
      officialVerificationRequirements.push(msg);
    }
  };

  const hasValue = (v) =>
    v !== undefined && v !== null && !(typeof v === "string" && v.trim() === "");

  const hasAgeLimit =
    (e.minAge !== undefined && e.minAge !== null) ||
    (e.maxAge !== undefined && e.maxAge !== null);
  if (hasAgeLimit) {
    const minTxt = e.minAge !== undefined && e.minAge !== null ? e.minAge : "Any";
    const maxTxt = e.maxAge !== undefined && e.maxAge !== null ? e.maxAge : "Any";
    importantConditions.push(`Age range: ${minTxt} – ${maxTxt} years`);
    if (!hasValue(profile.age)) pushMissing("Age");
    else {
      const res = checkAgeRule(profile, e);
      if (res.pass && res.reason) matchedCriteria.push(res.reason);
      else if (!res.pass) failedCriteria.push(res.reason);
    }
  }

  if (e.maxAnnualIncome !== undefined && e.maxAnnualIncome !== null) {
    importantConditions.push(
      `Maximum annual${e.incomeBasis === "household" ? " household" : ""} income: ₹${Number(
        e.maxAnnualIncome
      ).toLocaleString("en-IN")}`
    );
    if (!hasValue(profile.annualIncome)) pushMissing("Annual income");
    else {
      const res = checkIncomeRule(profile, e);
      if (res.pass && res.reason) matchedCriteria.push(res.reason);
      else if (!res.pass) failedCriteria.push(res.reason);
    }
  }

  if (e.minAnnualIncome !== undefined && e.minAnnualIncome !== null) {
    importantConditions.push(
      `Minimum annual income: ₹${Number(e.minAnnualIncome).toLocaleString("en-IN")}`
    );
    if (!hasValue(profile.annualIncome)) pushMissing("Annual income");
    else {
      const res = checkMinIncomeRule(profile, e);
      if (res.pass && res.reason) matchedCriteria.push(res.reason);
      else if (!res.pass) failedCriteria.push(res.reason);
    }
  }

  if (e.incomeBasis === "household") {
    pushUnverified(
      "Assessed against total household annual income rather than individual income alone."
    );
  }

  const tierEval = checkIncomeTiersRule(profile, e);
  let matchedIncomeTier = null;
  if (Array.isArray(e.incomeTiers) && e.incomeTiers.length > 0) {
    importantConditions.push(
      `Income tiers: ${e.incomeTiers.map((t) => t.label || t.description).filter(Boolean).join(", ")}`
    );
    if (!tierEval.pass) {
      failedCriteria.push(tierEval.reason);
    } else if (tierEval.reason) {
      matchedCriteria.push(tierEval.reason);
      matchedIncomeTier = tierEval.tierLabel;
    }
  }

  if (Array.isArray(e.gender) && e.gender.length > 0) {
    importantConditions.push(`Eligible gender: ${e.gender.join(", ")}`);
    if (!hasValue(profile.gender)) pushMissing("Gender");
    else {
      const res = checkGenderRule(profile, e);
      if (res.pass && res.reason) matchedCriteria.push(res.reason);
      else if (!res.pass) failedCriteria.push(res.reason);
    }
  }

  if (Array.isArray(e.states) && e.states.length > 0) {
    importantConditions.push(`Applicable states: ${e.states.join(", ")}`);
    if (!hasValue(profile.state)) pushMissing("State of residence");
    else {
      const res = checkStateRule(profile, e);
      if (res.pass && res.reason) matchedCriteria.push(res.reason);
      else if (!res.pass) failedCriteria.push(res.reason);
    }
  } else {
    matchedCriteria.push("Available across all Indian states.");
  }

  if (Array.isArray(e.excludedStates) && e.excludedStates.length > 0) {
    importantConditions.push(`Excluded states: ${e.excludedStates.join(", ")}`);
    if (!hasValue(profile.state)) pushMissing("State of residence");
    else {
      const res = checkExcludedStatesRule(profile, e);
      if (res.pass && res.reason) matchedCriteria.push(res.reason);
      else if (!res.pass) failedCriteria.push(res.reason);
    }
  }

  if (Array.isArray(e.occupations) && e.occupations.length > 0) {
    importantConditions.push(`Eligible occupations: ${e.occupations.join(", ")}`);
    if (!hasValue(profile.occupation)) pushMissing("Occupation");
    else {
      const res = checkOccupationRule(profile, e);
      if (res.pass && res.reason) matchedCriteria.push(res.reason);
      else if (!res.pass) failedCriteria.push(res.reason);
    }
  }

  if (Array.isArray(e.casteCategories) && e.casteCategories.length > 0) {
    importantConditions.push(`Eligible categories: ${e.casteCategories.join(", ")}`);
    if (!hasValue(profile.category)) pushMissing("Social category");
    else {
      const res = checkCategoryRule(profile, e);
      if (res.pass && res.reason) matchedCriteria.push(res.reason);
      else if (!res.pass) failedCriteria.push(res.reason);
    }
  }

  if (Array.isArray(e.education) && e.education.length > 0) {
    importantConditions.push(`Minimum education: ${e.education.join(", ")}`);
    if (!hasValue(profile.education)) pushMissing("Education level");
    else {
      const res = checkEducationRule(profile, e);
      if (res.pass && res.reason) matchedCriteria.push(res.reason);
      else if (!res.pass) failedCriteria.push(res.reason);
    }
  }

  if (e.ruralUrban && normalize(e.ruralUrban) !== "both") {
    importantConditions.push(`Residence area: ${e.ruralUrban}`);
    const ruRes = checkRuralUrbanRule(profile, e);
    if (!ruRes.pass) failedCriteria.push(ruRes.reason);
    else if (ruRes.missing) {
      pushMissing(ruRes.missingField);
      if (ruRes.verificationNote) pushUnverified(ruRes.verificationNote);
    } else if (ruRes.reason) matchedCriteria.push(ruRes.reason);
  }

  if (e.bplRequired === true) {
    importantConditions.push("Requires Below Poverty Line (BPL) household status");
    const bplRes = checkBplRule(profile, e);
    if (!bplRes.pass) failedCriteria.push(bplRes.reason);
    else if (bplRes.missing) {
      pushMissing(bplRes.missingField);
      if (bplRes.verificationNote) pushUnverified(bplRes.verificationNote);
    } else if (bplRes.reason) {
      matchedCriteria.push(bplRes.reason);
      pushUnverified("Official BPL ration card verification is required at application time.");
    }
  }

  if (e.disabilityCriteria?.required === true) {
    importantConditions.push(
      e.disabilityCriteria.description || "Requires certified disability status"
    );
    const disRes = checkDisabilityRule(profile, e);
    if (!disRes.pass) failedCriteria.push(disRes.reason);
    else if (disRes.missing) {
      pushMissing(disRes.missingField);
      if (disRes.verificationNote) pushUnverified(disRes.verificationNote);
    } else if (disRes.reason) {
      matchedCriteria.push(disRes.reason);
      pushUnverified("Valid UDID or government disability certificate is required.");
    }
  }

  if (e.minorityCriteria?.required === true) {
    importantConditions.push(
      e.minorityCriteria.description || "Requires notified minority community status"
    );
    const minRes = checkMinorityRule(profile, e);
    if (!minRes.pass) failedCriteria.push(minRes.reason);
    else if (minRes.missing) {
      pushMissing(minRes.missingField);
      if (minRes.verificationNote) pushUnverified(minRes.verificationNote);
    } else if (minRes.reason) {
      matchedCriteria.push(minRes.reason);
      pushUnverified("Community certificate verification required on official portal.");
    }
  }

  if (e.landOwnership?.required || e.landOwnership?.maxHectares || e.landOwnership?.minAcres || e.landOwnership?.maxAcres) {
    const landDesc =
      e.landOwnership.description || "Requires landholding / cultivation record verification.";
    importantConditions.push(landDesc);
    pushUnverified(landDesc);
  }

  if (Array.isArray(e.exclusions)) {
    for (const ex of e.exclusions) {
      if (typeof ex === "string" && ex.trim()) {
        pushUnverified(`Exclusion check: ${ex.trim()}`);
      }
    }
  }

  if (Array.isArray(e.additionalConditions)) {
    for (const cond of e.additionalConditions) {
      if (typeof cond === "string" && cond.trim()) {
        pushUnverified(cond.trim());
      }
    }
  }

  if (Array.isArray(e.unverifiedConditions)) {
    for (const cond of e.unverifiedConditions) {
      if (typeof cond === "string" && cond.trim()) {
        pushUnverified(cond.trim());
      }
    }
  }

  const orRes = checkOrBranchesRule(profile, e);
  if (orRes.status === "pass" && orRes.reason) {
    matchedCriteria.push(orRes.reason);
  } else if (orRes.status === "fail") {
    failedCriteria.push(orRes.reason);
  } else if (orRes.status === "unverified" && orRes.reason) {
    pushUnverified(orRes.reason);
  }

  for (const note of manualVerificationConditions || []) {
    pushUnverified(note);
  }

  let eligibilityCompatibility = "Eligible";
  if (failedCriteria.length > 0) {
    eligibilityCompatibility = "Not Eligible";
  } else if (missingInformation.length > 0) {
    eligibilityCompatibility = "Insufficient Information";
  } else if (unverifiedConditions.length > 0 || officialVerificationRequirements.length > 0) {
    eligibilityCompatibility = "Potentially Eligible";
  }

  return {
    eligibilityCompatibility,
    eligible:
      eligibilityCompatibility === "Eligible" ||
      eligibilityCompatibility === "Potentially Eligible",
    matchedCriteria,
    failedCriteria,
    unmatchedCriteria: failedCriteria,
    missingInformation,
    importantConditions,
    unverifiedConditions,
    officialVerificationRequirements,
    manualVerificationConditions: unverifiedConditions,
    matchedIncomeTier,
  };
};

// =============================================================================
// GET ELIGIBLE SCHEMES
//
// Loads the user's profile, validates that required fields are present, then
// evaluates every active scheme against the user's profile.
// =============================================================================

const getEligibleSchemes = async (userId) => {
  // Retrieve only the user profile fields needed by the eligibility engine.
  const user = await User.findById(userId)
    .select(
      "age gender state annualIncome occupation category education residenceType isBpl isMinority hasDisability disabilityPercentage"
    )
    .lean();

  if (!user) {
    const error = new Error("User not found.");
    error.statusCode = 404;
    throw error;
  }

  /*
    Check which profile fields required by the eligibility engine are missing.

    These seven fields can each affect eligibility for at least one scheme
    in the database.  We require all of them to be present before running
    the engine so that "no matches" is not confused with "profile incomplete".
  */
  const requiredProfileFields = [
    "age",
    "gender",
    "state",
    "annualIncome",
    "occupation",
    "category",
    "education",
  ];

  const missingProfileFields = requiredProfileFields.filter((field) => {
    const value = user[field];
    return (
      value === undefined ||
      value === null ||
      (typeof value === "string" && value.trim() === "")
    );
  });

  /*
    Return early with a distinct status so the frontend can tell the user
    exactly which profile fields need to be filled in — rather than
    incorrectly showing "not eligible".
  */
  if (missingProfileFields.length > 0) {
    return {
      schemes: [],
      profileComplete: false,
      missingProfileFields,
      userState: user.state || null,
      status: "incomplete_profile",
    };
  }

  // Only evaluate schemes that are currently accepting applications and not past endDate.
  const startOfTodayUtc = new Date();
  startOfTodayUtc.setUTCHours(0, 0, 0, 0);
  const schemes = await Scheme.find({
    "application.status": "Active",
    $or: [
      { "application.endDate": { $exists: false } },
      { "application.endDate": null },
      { "application.endDate": { $gte: startOfTodayUtc } },
      { "application.deadlineType": { $in: ["rolling", "seasonal"] } },
    ],
  })
    .select(
      "name estimatedBenefit category description.shortDescription department requiredDocuments officialLinks.applicationPortal application eligibility tags"
    )
    .lean();

  const eligibleSchemes = [];

  for (const scheme of schemes) {
    const result = checkSchemeEligibility(user, scheme);

    if (result.eligible) {
      eligibleSchemes.push({
        schemeId: scheme._id,
        name: scheme.name,
        estimatedBenefit: scheme.estimatedBenefit,
        category: scheme.category,
        shortDescription: scheme.description?.shortDescription,
        department: scheme.department,
        requiredDocuments: scheme.requiredDocuments,
        applicationPortal: scheme.officialLinks?.applicationPortal,
        application: scheme.application
          ? {
              status: scheme.application.status || null,
              startDate: scheme.application.startDate || null,
              endDate: scheme.application.endDate || null,
              processingTime: scheme.application.processingTime || null,
            }
          : null,
        applicableStates: Array.isArray(scheme.eligibility?.states)
          ? scheme.eligibility.states
          : [],
        tags: Array.isArray(scheme.tags) ? scheme.tags : [],
        reasons: result.reasons,
      });
    }
  }

  return {
    schemes: eligibleSchemes,
    profileComplete: true,
    missingProfileFields: [],
    userState: user.state || null,
    status: eligibleSchemes.length > 0 ? "eligible" : "not_eligible",
  };
};

module.exports = {
  // Exported so the test script can import and unit-test them directly.
  checkSchemeEligibility,
  evaluateDetailedEligibility,
  getEligibleSchemes,
  // Internals exported for tests only — not used by controllers.
  _internal: {
    educationRank,
    EDUCATION_HIERARCHY,
    OCCUPATION_ALIASES,
    normalizeOccupation,
    normalize,
    normalizedIncludes,
    checkAgeRule,
    checkIncomeRule,
    checkMinIncomeRule,
    checkGenderRule,
    checkStateRule,
    checkExcludedStatesRule,
    checkOccupationRule,
    checkCategoryRule,
    checkEducationRule,
    checkRuralUrbanRule,
    checkBplRule,
    checkDisabilityRule,
    checkMinorityRule,
    checkIncomeTiersRule,
    checkOrBranchesRule,
  },
};