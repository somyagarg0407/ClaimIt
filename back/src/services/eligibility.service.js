const Scheme = require("../models/Scheme.model");
const User = require("../models/User.model");

/*
  Check whether a user is eligible for a single scheme.

  This function contains the core eligibility business logic.
  It does NOT deal with HTTP requests or responses.
*/
const checkSchemeEligibility = (user, scheme) => {
  const eligibility = scheme.eligibility;

  const reasons = [];

  // ---------------------------------------
  // AGE
  // ---------------------------------------

  if (eligibility.minAge !== undefined || eligibility.maxAge !== undefined) {
    if (user.age === undefined || user.age === null) {
      return {
        eligible: false,
        reasons: ["Age is required to determine eligibility."],
      };
    }

    if (eligibility.minAge !== undefined && user.age < eligibility.minAge) {
      return {
        eligible: false,
        reasons: [`Your age must be at least ${eligibility.minAge} years.`],
      };
    }

    if (eligibility.maxAge !== undefined && user.age > eligibility.maxAge) {
      return {
        eligible: false,
        reasons: [`Your age must not exceed ${eligibility.maxAge} years.`],
      };
    }

    reasons.push("Your age is within the eligible age range.");
  }

  // ---------------------------------------
  // GENDER
  // ---------------------------------------

  if (eligibility.gender && eligibility.gender.length > 0) {
    if (!user.gender) {
      return {
        eligible: false,
        reasons: ["Gender is required to determine eligibility."],
      };
    }

    if (!eligibility.gender.includes(user.gender)) {
      return {
        eligible: false,
        reasons: [
          "Your gender does not match the scheme's eligibility criteria.",
        ],
      };
    }

    reasons.push("Your gender matches the scheme's eligibility criteria.");
  }

  // ---------------------------------------
  // STATE
  // ---------------------------------------

  if (eligibility.states && eligibility.states.length > 0) {
    if (!user.state) {
      return {
        eligible: false,
        reasons: ["State is required to determine eligibility."],
      };
    }

    if (!eligibility.states.includes(user.state)) {
      return {
        eligible: false,
        reasons: ["The scheme is not available in your state."],
      };
    }

    reasons.push("The scheme is available in your state.");
  } else {
    reasons.push("The scheme is available across all states.");
  }

  // ---------------------------------------
  // OCCUPATION
  // ---------------------------------------

  if (eligibility.occupations && eligibility.occupations.length > 0) {
    if (!user.occupation) {
      return {
        eligible: false,
        reasons: ["Occupation is required to determine eligibility."],
      };
    }

    if (!eligibility.occupations.includes(user.occupation)) {
      return {
        eligible: false,
        reasons: [
          "Your occupation does not match the scheme's eligibility criteria.",
        ],
      };
    }

    reasons.push("Your occupation matches the scheme's eligibility criteria.");
  }

  // ---------------------------------------
  // ANNUAL INCOME
  // ---------------------------------------

  if (eligibility.maxAnnualIncome !== undefined) {
    if (user.annualIncome === undefined || user.annualIncome === null) {
      return {
        eligible: false,
        reasons: ["Annual income is required to determine eligibility."],
      };
    }

    if (user.annualIncome > eligibility.maxAnnualIncome) {
      return {
        eligible: false,
        reasons: [
          `Your annual income must not exceed ₹${eligibility.maxAnnualIncome}.`,
        ],
      };
    }

    reasons.push("Your annual income is within the eligible limit.");
  }

  // ---------------------------------------
  // CATEGORY / CASTE CATEGORY
  // ---------------------------------------

  if (eligibility.casteCategories && eligibility.casteCategories.length > 0) {
    if (!user.category) {
      return {
        eligible: false,
        reasons: ["Category is required to determine eligibility."],
      };
    }

    if (!eligibility.casteCategories.includes(user.category)) {
      return {
        eligible: false,
        reasons: [
          "Your category does not match the scheme's eligibility criteria.",
        ],
      };
    }

    reasons.push("Your category is eligible for this scheme.");
  }

  // ---------------------------------------
  // EDUCATION
  // ---------------------------------------

  if (eligibility.education && eligibility.education.length > 0) {
    if (!user.education) {
      return {
        eligible: false,
        reasons: ["Education level is required to determine eligibility."],
      };
    }

    if (!eligibility.education.includes(user.education)) {
      return {
        eligible: false,
        reasons: [
          "Your education level does not match the scheme's eligibility criteria.",
        ],
      };
    }

    reasons.push("Your education level matches the scheme's criteria.");
  }

  return {
    eligible: true,
    reasons,
  };
};

/*
  Find all schemes for which the current user is eligible.
*/
const getEligibleSchemes = async (userId) => {
  // Get the user's profile.
  const user = await User.findById(userId).select("-password").lean();

  if (!user) {
    const error = new Error("User not found.");
    error.statusCode = 404;
    throw error;
  }

  /*
    Check whether the user has completed the profile fields
    required by the eligibility engine.

    These fields are required because they can affect scheme
    eligibility.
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
    If the profile is incomplete, do not run the eligibility
    engine yet.

    This allows the API to distinguish between:
    - incomplete profile
    - complete profile but not eligible
    - complete profile with eligible schemes
  */
  if (missingProfileFields.length > 0) {
    return {
      schemes: [],
      profileComplete: false,
      missingProfileFields,
      status: "incomplete_profile",
    };
  }

  // Only currently active schemes should be returned.
  const schemes = await Scheme.find({
    "application.status": "Active",
  }).lean();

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
    status:
      eligibleSchemes.length > 0 ? "eligible" : "not_eligible",
  };
};

module.exports = {
  checkSchemeEligibility,
  getEligibleSchemes,
};