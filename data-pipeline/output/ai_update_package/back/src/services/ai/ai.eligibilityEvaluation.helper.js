const {
  evaluateDetailedEligibility,
} = require("../eligibility.service");

const ELIGIBILITY_LABELS = {
  ELIGIBLE: "Eligible",
  POTENTIALLY_ELIGIBLE: "Potentially Eligible",
  NOT_ELIGIBLE: "Not Eligible",
  INSUFFICIENT_INFO: "Insufficient Information",
};

const VALID_VERIFICATION_STATUSES = new Set([
  "verified",
  "needs_review",
  "incomplete",
  "unverified",
]);

function normalizeVerificationStatus(scheme) {
  const raw = String(scheme?.sourceVerification?.verificationStatus || "")
    .trim()
    .toLowerCase();
  return VALID_VERIFICATION_STATUSES.has(raw) ? raw : "unverified";
}

function isDiscoverableCatalogScheme(scheme) {
  const status = normalizeVerificationStatus(scheme);
  if (status === "verified") return true;
  if (status === "unverified") {
    return Boolean(String(scheme?.sourceVerification?.auditNotes || "").trim());
  }
  return false;
}

function buildDiscoverableSchemeMongoFilter() {
  return {
    $or: [
      { "sourceVerification.verificationStatus": "verified" },
      {
        "sourceVerification.verificationStatus": "unverified",
        "sourceVerification.auditNotes": { $exists: true, $ne: "" },
      },
    ],
  };
}

const AI_DISCLAIMER =
  "AI-generated explanations are informational only. Final eligibility and application decisions are determined by the relevant government department.";

const MANUAL_CONDITION_RULES = [
  {
    pattern: /land\s*ownership|landholding|cultivable\s*land/i,
    message:
      "Requires verification of landholding / land ownership records with revenue authorities.",
  },
  {
    pattern: /secc|socio[-\s]*economic\s*caste\s*census|deprivation\s*criteria/i,
    message:
      "Requires inclusion under SECC database deprivation or occupational criteria.",
  },
  {
    pattern: /bpl\s*ration\s*card|below\s*poverty\s*line|\bbpl\b|antyodaya/i,
    message:
      "Requires valid BPL (Below Poverty Line) Ration Card or household poverty status verification.",
  },
  {
    pattern: /property\s*documents|pucca\s*house|affordable\s*housing/i,
    message:
      "Requires property verification confirming the household does not already own a pucca house.",
  },
  {
    pattern: /birth\s*certificate\s*of\s*girl\s*child/i,
    message:
      "Requires a valid birth certificate of the girl child and parent/guardian account verification.",
  },
  {
    pattern: /bonafide|previous\s*year\s*mark\s*sheet|merit[-\s]*based/i,
    message:
      "Requires academic institution bonafide verification and previous mark sheet merit review.",
  },
  {
    pattern: /vending\s*certificate|letter\s*of\s*recommendation|street\s*vendor/i,
    message:
      "Requires a valid street vending certificate or local body letter of recommendation.",
  },
  {
    pattern: /business\s*plan|mudra|lending\s*institutions/i,
    message:
      "Requires a viable non-farm business plan and credit assessment by a participating bank or lender.",
  },
  {
    pattern: /unorganized\s*sector|migrant\s*worker|gig\s*worker/i,
    message:
      "Requires confirmation of unorganized worker status (and non-membership in EPFO/ESIC where applicable).",
  },
  {
    pattern: /\bdisab(?:ility|led)\b|\budid\b|\bdivyang\b|benchmark\s*disability|\d+%\s*(?:or\s*more\s*)?(?:certified\s*)?disability/i,
    message:
      "Requires valid disability certification (such as UDID or benchmark disability percentage).",
  },
  {
    pattern: /\bnotified\s*minority\b|\bminority\s*communit(?:y|ies)\b|\bminorities\b/i,
    message:
      "Requires verification of notified minority community status.",
  },
  {
    pattern: /not\s+(?:a\s+)?(?:serving|retired)\s+government|income\s+tax\s+payer|not\s+already\s+(?:receiving|availed)|not\s+covered\s+by|not\s+currently\s+in\s+default|must\s+not\s+own|excluding\s+|except\s+/i,
    message:
      "Contains explicit exclusion rules (such as tax-payer, government-employee, or prior-benefit exclusions) that must be verified manually.",
  },
  {
    pattern: /minimum\s+(?:annual\s+)?income/i,
    message:
      "Mentions a minimum income condition that should be verified against official guidelines.",
  },
  {
    pattern: /\beither\b.+\bor\b|\bany\s+one\s+of\b|\bjointly\s+owned\b|\bboth\s+loanee\s+and\s+non-loanee\b|\bco-applicant\b/i,
    message:
      "Contains conditional or OR-based eligibility rules requiring review of official scheme guidelines.",
  },
];

function getIstDayMs(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(date));

  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  return Date.UTC(year, month - 1, day);
}

function classifySchemeAvailability(scheme, now = new Date()) {
  const appStatus = scheme?.application?.status || "Active";
  const rawEndDate = scheme?.application?.endDate;
  const parsedEnd = rawEndDate ? new Date(rawEndDate) : null;
  const hasValidEndDate = Boolean(parsedEnd && !Number.isNaN(parsedEnd.getTime()));

  const isExpired =
    hasValidEndDate && getIstDayMs(parsedEnd) < getIstDayMs(now);

  if (appStatus === "Closed") {
    return {
      isOpen: false,
      availabilityStatus: "Closed",
      reason: "Applications for this scheme are currently closed.",
    };
  }

  if (isExpired) {
    const formattedDate = parsedEnd.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    return {
      isOpen: false,
      availabilityStatus: "Expired",
      reason: `The application deadline expired on ${formattedDate}.`,
    };
  }

  if (appStatus === "Upcoming") {
    return {
      isOpen: false,
      availabilityStatus: "Upcoming",
      reason: "This scheme is marked Upcoming and not yet open for applications.",
    };
  }

  return {
    isOpen: true,
    availabilityStatus: "Active",
    reason: null,
  };
}

function extractManualVerificationConditions(scheme) {
  const conditions = [];
  const seen = new Set();

  function addUnique(msg) {
    if (msg && !seen.has(msg)) {
      seen.add(msg);
      conditions.push(msg);
    }
  }

  const combinedText = [
    ...(scheme.category || []),
    ...(scheme.requiredDocuments || []),
    ...(scheme.eligibility?.occupations || []),
    ...(scheme.eligibility?.casteCategories || []),
    ...(scheme.tags || []),
    scheme.description?.shortDescription || "",
    scheme.description?.fullDescription || "",
  ].join(" | ");

  for (const rule of MANUAL_CONDITION_RULES) {
    if (rule.pattern.test(combinedText)) {
      addUnique(rule.message);
    }
  }

  if (Array.isArray(scheme.eligibility?.additionalConditions)) {
    for (const cond of scheme.eligibility.additionalConditions) {
      if (typeof cond === "string" && cond.trim()) {
        addUnique(cond.trim());
      }
    }
  }

  const availability = classifySchemeAvailability(scheme);
  if (!availability.isOpen && availability.reason) {
    addUnique(availability.reason);
  }

  const verifStatus = scheme.sourceVerification?.verificationStatus;
  if (verifStatus && verifStatus !== "verified") {
    addUnique(
      `Scheme metadata verification status is "${verifStatus}" — confirm current criteria on the official portal.`
    );
  }

  return conditions;
}

function evaluateSchemeEligibilityDetailed(profile = {}, scheme) {
  const manualVerificationConditions = extractManualVerificationConditions(scheme);
  return evaluateDetailedEligibility(profile, scheme, {
    manualVerificationConditions,
  });
}

function buildDeterministicMatchExplanation(scheme, evaluation) {
  const status = evaluation.eligibilityCompatibility;

  if (status === ELIGIBILITY_LABELS.NOT_ELIGIBLE) {
    return `Your current profile does not satisfy ${
      evaluation.unmatchedCriteria[0] || "all mandatory criteria"
    } for ${scheme.name}.`;
  }

  if (status === ELIGIBILITY_LABELS.INSUFFICIENT_INFO) {
    return `To evaluate ${scheme.name} accurately, please provide: ${evaluation.missingInformation.join(
      ", "
    )}.`;
  }

  if (status === ELIGIBILITY_LABELS.POTENTIALLY_ELIGIBLE) {
    const firstManual = evaluation.manualVerificationConditions[0];
    return `You satisfy the supported ClaimIt profile criteria for ${scheme.name}. However, ${
      firstManual
        ? firstManual.charAt(0).toLowerCase() + firstManual.slice(1)
        : "additional official verification is required before applying."
    }`;
  }

  return `Based on the profile details evaluated in ClaimIt, you meet all supported eligibility criteria for ${scheme.name}.`;
}

function buildDeterministicEligibilityExplanation(scheme, evaluation) {
  const status = evaluation.eligibilityCompatibility;
  const nextSteps = [];

  if (status === ELIGIBILITY_LABELS.NOT_ELIGIBLE) {
    nextSteps.push(
      "Review the unmatched criteria below and verify if your saved profile details are accurate."
    );
    nextSteps.push(
      "Explore other schemes on ClaimIt Discover that match your current profile."
    );
  } else if (status === ELIGIBILITY_LABELS.INSUFFICIENT_INFO) {
    nextSteps.push(
      `Complete missing profile details (${evaluation.missingInformation.join(
        ", "
      )}) in your ClaimIt Profile.`
    );
    nextSteps.push(
      "Check the official scheme guidelines and required documents before applying."
    );
  } else {
    if (evaluation.manualVerificationConditions.length > 0) {
      nextSteps.push(
        "Verify the manual eligibility conditions listed below against your official documents."
      );
    }
    nextSteps.push(
      "Prepare the required documents and start tracking the application in My Claims when ready."
    );
    nextSteps.push(
      "Review the final official guidelines and submit directly on the government portal."
    );
  }

  const summary = buildDeterministicMatchExplanation(scheme, evaluation);
  const suitabilityReason =
    scheme.description?.shortDescription ||
    `${scheme.name} offers ${scheme.estimatedBenefit} under ${scheme.department}.`;

  return {
    summary,
    suitabilityReason,
    nextSteps,
  };
}

module.exports = {
  ELIGIBILITY_LABELS,
  AI_DISCLAIMER,
  normalizeVerificationStatus,
  isDiscoverableCatalogScheme,
  buildDiscoverableSchemeMongoFilter,
  classifySchemeAvailability,
  evaluateSchemeEligibilityDetailed,
  extractManualVerificationConditions,
  buildDeterministicMatchExplanation,
  buildDeterministicEligibilityExplanation,
};
