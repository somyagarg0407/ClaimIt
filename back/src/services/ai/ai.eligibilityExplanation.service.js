const crypto = require("crypto");
const mongoose = require("mongoose");
const Scheme = require("../../models/Scheme.model");
const User = require("../../models/User.model");
const aiProvider = require("./ai.provider");
const { aiCache } = require("./ai.cache");
const { buildEligibilityExplanationPrompt } = require("./ai.promptTemplates");
const {
  AI_DISCLAIMER,
  normalizeVerificationStatus,
  classifySchemeAvailability,
  buildDeterministicEligibilityExplanation,
  evaluateSchemeEligibilityDetailed,
} = require("./ai.eligibilityEvaluation.helper");

function validateEligibilityAiOutput(aiData) {
  if (!aiData || typeof aiData !== "object") return null;
  if (typeof aiData.summary !== "string" || !aiData.summary.trim()) return null;
  if (
    typeof aiData.suitabilityReason !== "string" ||
    !aiData.suitabilityReason.trim()
  ) {
    return null;
  }

  if (!Array.isArray(aiData.nextSteps)) return null;
  const cleanSteps = aiData.nextSteps
    .filter((s) => typeof s === "string" && s.trim().length > 0)
    .map((s) => s.trim().slice(0, 260))
    .slice(0, 5);

  if (cleanSteps.length === 0) return null;

  return {
    summary: aiData.summary.trim().slice(0, 600),
    suitabilityReason: aiData.suitabilityReason.trim().slice(0, 600),
    nextSteps: cleanSteps,
  };
}

async function explainEligibilityWithAi({
  schemeId,
  userId,
  language = "English",
}) {
  if (!schemeId || !mongoose.isValidObjectId(schemeId)) {
    const err = new Error("A valid Scheme ID is required.");
    err.statusCode = 400;
    throw err;
  }

  const [scheme, user] = await Promise.all([
    Scheme.findById(schemeId).lean(),
    User.findById(userId).select("-password").lean(),
  ]);

  if (!scheme) {
    const err = new Error("Scheme not found.");
    err.statusCode = 404;
    throw err;
  }

  if (!user) {
    const err = new Error("User not found.");
    err.statusCode = 404;
    throw err;
  }

  const evaluation = evaluateSchemeEligibilityDetailed(user, scheme);

  const profileSummary = {
    age: user.age ?? null,
    gender: user.gender || null,
    state: user.state || null,
    annualIncome: user.annualIncome ?? null,
    occupation: user.occupation || null,
    category: user.category || null,
    education: user.education || null,
    ...(user.residenceType ? { residenceType: user.residenceType } : {}),
    ...(typeof user.isBpl === "boolean" ? { isBpl: user.isBpl } : {}),
    ...(typeof user.isMinority === "boolean"
      ? { isMinority: user.isMinority }
      : {}),
    ...(typeof user.hasDisability === "boolean"
      ? { hasDisability: user.hasDisability }
      : {}),
    ...(user.disabilityPercentage !== undefined &&
    user.disabilityPercentage !== null
      ? { disabilityPercentage: user.disabilityPercentage }
      : {}),
  };

  const cacheKey = crypto
    .createHash("sha256")
    .update(
      `${String(user._id)}::${schemeId}::${JSON.stringify(profileSummary)}::${language}::${scheme.updatedAt || ""}`
    )
    .digest("hex");

  const cached = aiCache.get(`explain:${cacheKey}`);
  if (cached) {
    return { ...cached, cached: true };
  }

  let aiUsed = false;
  let fallbackUsed = false;
  let fallbackReason = null;

  const promptPayload = buildEligibilityExplanationPrompt({
    profileSummary,
    scheme,
    evaluation,
    language,
  });

  const aiRes = await aiProvider.generateJson({
    ...promptPayload,
    maxOutputTokens: 550,
  });

  let explanationText = null;
  if (aiRes.ok) {
    explanationText = validateEligibilityAiOutput(aiRes.data);
    if (explanationText) {
      aiUsed = true;
    } else {
      console.warn(
        "[AI Eligibility] Model output failed schema validation; using deterministic fallback."
      );
      fallbackUsed = true;
      fallbackReason = "invalid_ai_output";
    }
  } else {
    console.warn(
      `[AI Eligibility] Provider fallback (${aiRes.reason || "ai_unavailable"}): ${
        aiRes.error || "no error detail"
      }`
    );
    fallbackUsed = true;
    fallbackReason = aiRes.reason || "ai_unavailable";
  }

  if (!explanationText) {
    explanationText = buildDeterministicEligibilityExplanation(
      scheme,
      evaluation
    );
  }

  const availability = classifySchemeAvailability(scheme);

  const responsePayload = {
    scheme: {
      _id: String(scheme._id),
      name: scheme.name,
      estimatedBenefit: scheme.estimatedBenefit,
      category: scheme.category,
      department: scheme.department,
      requiredDocuments: scheme.requiredDocuments || [],
      applicationPortal: scheme.officialLinks?.applicationPortal || "",
      applicationStatus: scheme.application?.status || "Active",
      availabilityStatus: availability.availabilityStatus,
      verificationStatus: normalizeVerificationStatus(scheme),
      lastVerifiedDate:
        scheme.sourceVerification?.lastVerifiedDate ||
        scheme.sourceVerification?.verifiedAt ||
        null,
      mySchemeUrl: scheme.sourceVerification?.mySchemeUrl || null,
      auditNotes: scheme.sourceVerification?.auditNotes || null,
    },
    eligibilityCompatibility: evaluation.eligibilityCompatibility,
    summary: explanationText.summary,
    suitabilityReason: explanationText.suitabilityReason,
    matchedCriteria: evaluation.matchedCriteria,
    failedCriteria: evaluation.failedCriteria || evaluation.unmatchedCriteria,
    unmatchedCriteria: evaluation.unmatchedCriteria,
    missingInformation: evaluation.missingInformation,
    unverifiedConditions:
      evaluation.unverifiedConditions || evaluation.manualVerificationConditions,
    officialVerificationRequirements:
      evaluation.officialVerificationRequirements ||
      evaluation.manualVerificationConditions,
    verificationRequirements: evaluation.manualVerificationConditions,
    importantConditions: evaluation.importantConditions,
    matchedIncomeTier: evaluation.matchedIncomeTier || null,
    nextSteps: explanationText.nextSteps,
    aiUsed,
    fallbackUsed,
    fallbackReason,
    cached: false,
    disclaimer: AI_DISCLAIMER,
  };

  if (aiUsed && !fallbackUsed) {
    aiCache.set(`explain:${cacheKey}`, responsePayload);
  }

  return responsePayload;
}

module.exports = {
  explainEligibilityWithAi,
  _internal: {
    validateEligibilityAiOutput,
  },
};
