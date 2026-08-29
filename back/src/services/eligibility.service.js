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
// MAIN ELIGIBILITY CHECKER
//
// Runs all rules in sequence.  Returns the first failure — this preserves the
// original early-exit behaviour and keeps reasons easy to understand.
//
// Note: if you want ALL failure reasons at once (not just the first), you would
// collect them instead of returning early.  For now, one clear reason per check
// is the design goal.
// =============================================================================

const checkSchemeEligibility = (user, scheme) => {
  const e = scheme.eligibility;
  const reasons = [];

  const rules = [
    checkAgeRule(user, e),
    checkIncomeRule(user, e),
    checkGenderRule(user, e),
    checkStateRule(user, e),
    checkOccupationRule(user, e),
    checkCategoryRule(user, e),
    checkEducationRule(user, e),
  ];

  for (const result of rules) {
    if (!result.pass) {
      // Return immediately on first failure with a clear human-readable reason.
      return { eligible: false, reasons: [result.reason] };
    }
    // Only include reasons that are meaningful (skip null for unrestricted rules).
    if (result.reason !== null) {
      reasons.push(result.reason);
    }
  }

  return { eligible: true, reasons };
};

// =============================================================================
// GET ELIGIBLE SCHEMES
//
// Loads the user's profile, validates that required fields are present, then
// evaluates every active scheme against the user's profile.
// =============================================================================

const getEligibleSchemes = async (userId) => {
  // Retrieve the authenticated user's profile from MongoDB.
  const user = await User.findById(userId).select("-password").lean();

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
      status: "incomplete_profile",
    };
  }

  // Only evaluate schemes that are currently accepting applications.
  const schemes = await Scheme.find({ "application.status": "Active" }).lean();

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
        reasons: result.reasons,
      });
    }
  }

  return {
    schemes: eligibleSchemes,
    profileComplete: true,
    missingProfileFields: [],
    status: eligibleSchemes.length > 0 ? "eligible" : "not_eligible",
  };
};

module.exports = {
  // Exported so the test script can import and unit-test them directly.
  checkSchemeEligibility,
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
    checkGenderRule,
    checkStateRule,
    checkOccupationRule,
    checkCategoryRule,
    checkEducationRule,
  },
};