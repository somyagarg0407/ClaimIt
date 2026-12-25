const User = require("../../models/User.model");
const Claim = require("../../models/Claim.model");
const { ChatMessage } = require("../../models/ChatMessage.model");
const {
  normalizeClaimStatus,
  normalizeDocumentStatus,
} = require("../../constants/claim.constants");

const RECENT_MESSAGE_LIMIT = 6;

function buildSafeUserProfile(userDoc) {
  if (!userDoc) return {};

  const safe = {};
  if (userDoc.age !== undefined && userDoc.age !== null) safe.age = userDoc.age;
  if (userDoc.gender) safe.gender = userDoc.gender;
  if (userDoc.state) safe.state = userDoc.state;
  if (userDoc.annualIncome !== undefined && userDoc.annualIncome !== null) {
    safe.annualIncome = userDoc.annualIncome;
  }
  if (userDoc.occupation) safe.occupation = userDoc.occupation;
  if (userDoc.category) safe.category = userDoc.category;
  if (userDoc.education) safe.education = userDoc.education;
  if (userDoc.residenceType) safe.residenceType = userDoc.residenceType;
  if (typeof userDoc.isBpl === "boolean") safe.isBpl = userDoc.isBpl;
  if (typeof userDoc.isMinority === "boolean") safe.isMinority = userDoc.isMinority;
  if (typeof userDoc.hasDisability === "boolean") {
    safe.hasDisability = userDoc.hasDisability;
  }
  if (
    userDoc.disabilityPercentage !== undefined &&
    userDoc.disabilityPercentage !== null
  ) {
    safe.disabilityPercentage = userDoc.disabilityPercentage;
  }
  if (Array.isArray(userDoc.interestedCategories) && userDoc.interestedCategories.length > 0) {
    safe.interestedCategories = userDoc.interestedCategories;
  }

  return safe;
}

function buildMinimizedAiProfile(profile) {
  if (!profile || typeof profile !== "object") return {};

  // N-04: Sensitive eligibility attributes (caste/category, BPL, minority, disability,
  // gender, exact age, exact income) are evaluated locally by the deterministic engine
  // and must NOT be sent to Gemini. Only generalized non-identifying context is included.
  const minimized = {};
  if (profile.state) minimized.state = profile.state;
  if (profile.occupation) minimized.occupation = profile.occupation;
  if (profile.education) minimized.education = profile.education;
  if (profile.residenceType) minimized.residenceType = profile.residenceType;
  if (
    Array.isArray(profile.interestedCategories) &&
    profile.interestedCategories.length > 0
  ) {
    minimized.interestedCategories = profile.interestedCategories.slice(0, 10);
  }

  return minimized;
}

function getMissingProfileFields(safeProfile) {
  const missing = [];
  if (safeProfile.age === undefined) missing.push("Age");
  if (!safeProfile.gender) missing.push("Gender");
  if (!safeProfile.state) missing.push("State");
  if (safeProfile.annualIncome === undefined) missing.push("Annual income");
  if (!safeProfile.occupation) missing.push("Occupation");
  if (!safeProfile.category) missing.push("Category");
  if (!safeProfile.education) missing.push("Education");
  return missing;
}

async function getUserClaimsContext(userId) {
  const rawClaims = await Claim.find({ user: userId })
    .populate(
      "scheme",
      "name estimatedBenefit category department officialLinks.applicationPortal application.status application.endDate requiredDocuments"
    )
    .sort({ updatedAt: -1 })
    .lean();

  const claims = rawClaims.map((c) => {
    const status = normalizeClaimStatus(c.status) || "Planning to Apply";
    const docs = (c.documents || []).map((d) => ({
      name: d.name,
      status: normalizeDocumentStatus(d.status) || "Not Prepared",
    }));
    const pendingDocs = docs.filter((d) => d.status === "Not Prepared").map((d) => d.name);
    const readyDocs = docs.filter((d) => d.status === "Ready").map((d) => d.name);
    const submittedDocs = docs.filter((d) => d.status === "Submitted").map((d) => d.name);

    return {
      claimId: String(c._id),
      schemeId: c.scheme?._id ? String(c.scheme._id) : null,
      schemeName: c.scheme?.name || "Government Scheme",
      department: c.scheme?.department || "",
      estimatedBenefit: c.scheme?.estimatedBenefit || "",
      applicationPortal: c.scheme?.officialLinks?.applicationPortal || "",
      status,
      applicationIdRecorded: Boolean((c.applicationId || "").trim()),
      totalDocuments: docs.length,
      preparedCount: readyDocs.length + submittedDocs.length,
      pendingDocuments: pendingDocs,
      readyDocuments: readyDocs,
      submittedDocuments: submittedDocs,
      needsAttention:
        status === "Ready to Submit" ||
        status === "On Hold" ||
        status === "Rejected" ||
        pendingDocs.length > 0 ||
        (status === "Application Submitted" && !(c.applicationId || "").trim()),
      updatedAt: c.updatedAt,
    };
  });

  return {
    totalTracked: claims.length,
    claims,
  };
}

async function getBoundedConversationContext(conversation, userId) {
  if (!conversation) {
    return {
      recentMessages: [],
      contextSummary: "",
      activeSchemeIds: [],
    };
  }

  const recentDocs = await ChatMessage.find({
    conversation: conversation._id,
    user: userId,
  })
    .select("role content intent")
    .sort({ createdAt: -1, _id: -1 })
    .limit(RECENT_MESSAGE_LIMIT)
    .lean();

  const recentMessages = recentDocs.reverse().map((m) => ({
    role: m.role,
    content: String(m.content || "").slice(0, 600),
    intent: m.intent || null,
  }));

  return {
    recentMessages,
    contextSummary: conversation.contextSummary || "",
    activeSchemeIds: (conversation.activeSchemeIds || []).map((id) => String(id)),
  };
}

function buildUpdatedContextSummary(existingSummary, newUserMessage, schemesReferenced = []) {
  const parts = [];
  if (existingSummary) {
    parts.push(existingSummary);
  }
  const snippet = String(newUserMessage || "").trim().slice(0, 140);
  const schemeNames = schemesReferenced.map((s) => s.name).filter(Boolean).slice(0, 3);
  const entry = schemeNames.length > 0
    ? `Asked "${snippet}" (schemes: ${schemeNames.join(", ")})`
    : `Asked "${snippet}"`;

  parts.push(entry);
  // Keep summary bounded to last ~1200 chars
  const joined = parts.join(" | ");
  if (joined.length <= 1200) return joined;
  return joined.slice(joined.length - 1200);
}

async function loadUserAndClaimsContext(userId) {
  const [userDoc, claimsContext] = await Promise.all([
    User.findById(userId)
      .select(
        "fullName age gender state annualIncome occupation category education residenceType isBpl isMinority hasDisability disabilityPercentage interestedCategories"
      )
      .lean(),
    getUserClaimsContext(userId),
  ]);
  if (!userDoc) {
    const err = new Error("User not found.");
    err.statusCode = 404;
    throw err;
  }

  const safeProfile = buildSafeUserProfile(userDoc);
  const missingProfileFields = getMissingProfileFields(safeProfile);

  return {
    userFirstName: String(userDoc.fullName || "").trim().split(/\s+/)[0] || "there",
    safeProfile,
    missingProfileFields,
    claimsContext,
  };
}

module.exports = {
  RECENT_MESSAGE_LIMIT,
  buildSafeUserProfile,
  buildMinimizedAiProfile,
  getMissingProfileFields,
  getUserClaimsContext,
  getBoundedConversationContext,
  buildUpdatedContextSummary,
  loadUserAndClaimsContext,
};
