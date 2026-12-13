const fs = require("fs");
const path = require("path");
const Scheme = require("../models/Scheme.model");

const REVIEW_FILE = path.join(__dirname, "../data/schemes.review.json");
const UNSUPPORTED_CONDITIONS_FILE = path.join(
  __dirname,
  "../data/research/unsupported-eligibility-conditions.json"
);

function readOptionalJson(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function hasUnsupportedOrComplexRules(scheme) {
  const e = scheme?.eligibility || {};
  return Boolean(
    (Array.isArray(e.additionalConditions) && e.additionalConditions.length > 0) ||
      (Array.isArray(e.exclusions) && e.exclusions.length > 0) ||
      (Array.isArray(e.unverifiedConditions) && e.unverifiedConditions.length > 0) ||
      (Array.isArray(e.orBranches) && e.orBranches.length > 0) ||
      (Array.isArray(e.excludedStates) && e.excludedStates.length > 0) ||
      e.ruralUrban ||
      e.bplRequired === true ||
      e.disabilityCriteria?.required === true ||
      e.minorityCriteria?.required === true ||
      e.landOwnership?.required === true ||
      e.landOwnership?.maxHectares ||
      e.landOwnership?.minAcres ||
      (Array.isArray(e.incomeTiers) && e.incomeTiers.length > 0)
  );
}

function isHttpsUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

async function computeSchemeQualitySummary(now = new Date()) {
  const schemes = await Scheme.find({}).lean();

  let verifiedCount = 0;
  let needsReviewCount = 0;
  let incompleteCount = 0;
  let unverifiedOrUnflaggedCount = 0;

  const missingOfficialLinks = [];
  const missingRequiredDocuments = [];
  const expiredApplicationWindows = [];
  const unsupportedEligibilitySchemes = [];
  let latestVerificationDate = null;

  for (const s of schemes) {
    const verifStatus = s.sourceVerification?.verificationStatus || null;
    if (verifStatus === "verified") verifiedCount++;
    else if (verifStatus === "needs_review") needsReviewCount++;
    else if (verifStatus === "incomplete") incompleteCount++;
    else unverifiedOrUnflaggedCount++;

    const verifDateRaw =
      s.sourceVerification?.lastVerifiedDate || s.sourceVerification?.verifiedAt;
    if (verifDateRaw) {
      const dt = new Date(verifDateRaw);
      if (
        !Number.isNaN(dt.getTime()) &&
        (!latestVerificationDate || dt > latestVerificationDate)
      ) {
        latestVerificationDate = dt;
      }
    }

    const officialWebsite = s.officialLinks?.officialWebsite || "";
    const applicationPortal = s.officialLinks?.applicationPortal || "";
    if (!isHttpsUrl(officialWebsite) || !isHttpsUrl(applicationPortal)) {
      missingOfficialLinks.push(s.name);
    }

    if (!Array.isArray(s.requiredDocuments) || s.requiredDocuments.length === 0) {
      missingRequiredDocuments.push(s.name);
    }

    const endDateRaw = s.application?.endDate;
    if (endDateRaw) {
      const endDt = new Date(endDateRaw);
      if (!Number.isNaN(endDt.getTime()) && endDt < now) {
        expiredApplicationWindows.push(s.name);
      }
    }

    if (hasUnsupportedOrComplexRules(s)) {
      unsupportedEligibilitySchemes.push(s.name);
    }
  }

  const reviewData = readOptionalJson(REVIEW_FILE);
  const reviewList = Array.isArray(reviewData?.schemes) ? reviewData.schemes : [];
  const unsupportedResearch = readOptionalJson(UNSUPPORTED_CONDITIONS_FILE);

  return {
    totalSchemes: schemes.length,
    verificationBreakdown: {
      verified: verifiedCount,
      needs_review: needsReviewCount,
      incomplete: incompleteCount,
      unflagged: unverifiedOrUnflaggedCount,
    },
    verifiedSchemeCount: verifiedCount,
    needsReviewSchemeCount: needsReviewCount,
    incompleteSchemeCount: incompleteCount,
    missingOfficialLinksCount: missingOfficialLinks.length,
    missingOfficialLinks,
    missingRequiredDocumentsCount: missingRequiredDocuments.length,
    missingRequiredDocuments,
    expiredApplicationWindowsCount: expiredApplicationWindows.length,
    expiredApplicationWindows,
    unsupportedEligibilityRulesCount: unsupportedEligibilitySchemes.length,
    unsupportedEligibilitySchemes,
    lastVerificationDate: latestVerificationDate
      ? latestVerificationDate.toISOString()
      : null,
    researchAudit: {
      quarantinedReviewCount: reviewList.length,
      quarantinedBreakdown: {
        verifiedButBlocked: reviewList.filter(
          (r) => r.researchStatus === "verified"
        ).length,
        needs_review: reviewList.filter(
          (r) => r.researchStatus === "needs_review"
        ).length,
        incomplete: reviewList.filter(
          (r) => r.researchStatus === "incomplete"
        ).length,
      },
      cataloguedComplexRuleSchemes: Array.isArray(unsupportedResearch)
        ? unsupportedResearch.length
        : 0,
    },
  };
}

module.exports = {
  computeSchemeQualitySummary,
  hasUnsupportedOrComplexRules,
};
