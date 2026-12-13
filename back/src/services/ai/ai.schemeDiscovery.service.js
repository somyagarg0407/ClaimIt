const crypto = require("crypto");
const Scheme = require("../../models/Scheme.model");
const User = require("../../models/User.model");
const aiProvider = require("./ai.provider");
const { aiCache } = require("./ai.cache");
const {
  ALLOWED_CATEGORIES,
  ALLOWED_EDUCATION,
  buildQueryExtractionPrompt,
  buildDiscoveryExplanationPrompt,
} = require("./ai.promptTemplates");
const {
  AI_DISCLAIMER,
  ELIGIBILITY_LABELS,
  normalizeVerificationStatus,
  classifySchemeAvailability,
  buildDeterministicMatchExplanation,
  evaluateSchemeEligibilityDetailed,
} = require("./ai.eligibilityEvaluation.helper");

const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Jammu and Kashmir",
  "Ladakh",
  "Puducherry",
  "Chandigarh",
];

const STOP_WORDS = new Set([
  "i",
  "am",
  "a",
  "an",
  "the",
  "and",
  "or",
  "for",
  "from",
  "in",
  "to",
  "of",
  "my",
  "is",
  "are",
  "was",
  "with",
  "want",
  "need",
  "looking",
  "find",
  "scheme",
  "schemes",
  "government",
  "please",
  "help",
  "me",
  "year",
  "years",
  "old",
  "annual",
  "family",
  "income",
  "category",
  "belong",
  "eligible",
  "support",
  "that",
  "this",
  "any",
]);

const CATEGORY_KEYWORD_RULES = [
  {
    category: "Education",
    patterns: [/\bscholarship/i, /\beducation/i, /\btuition/i, /\bstudy/i, /\bschool/i, /\bcollege/i],
  },
  {
    category: "Students",
    patterns: [/\bstudent/i, /\bundergraduate/i, /\bpostgraduate/i, /\bcollege/i, /\bscholarship/i],
  },
  {
    category: "Farmers",
    patterns: [/\bfarmer/i, /\bfarming/i, /\bagricultur/i, /\bcrop/i, /\bkisan/i, /\blandholding/i],
  },
  {
    category: "Women",
    patterns: [/\bwoman/i, /\bwomen/i, /\bgirl/i, /\bmahila/i, /\blpg/i, /\bsukanya/i],
  },
  {
    category: "Senior Citizens",
    patterns: [/\bsenior\s*citizen/i, /\belderly/i, /\bpension/i, /\bretirement/i, /\bold\s*age/i],
  },
  {
    category: "Healthcare",
    patterns: [/\bhealth/i, /\bhospital/i, /\bmedical/i, /\btreatment/i, /\bayushman/i, /\blpg/i],
  },
  {
    category: "Housing",
    patterns: [/\bhous/i, /\bhome\s*loan/i, /\bawas/i, /\bpucca\s*house/i],
  },
  {
    category: "Business",
    patterns: [/\bbusiness/i, /\bstartup/i, /\bmudra/i, /\bentrepreneur/i, /\bvendor/i, /\bloan/i, /\bcredit/i],
  },
  {
    category: "Employment",
    patterns: [/\bemploy/i, /\bjob/i, /\bskill/i, /\btraining/i, /\bworker/i, /\blabour/i, /\blabor/i, /\bunorganized/i],
  },
  {
    category: "Disability",
    patterns: [/\bdisab/i, /\bhandicap/i, /\bdivyang/i, /\budid/i],
  },
  {
    category: "Minorities",
    patterns: [/\bminorit/i],
  },
];

function extractIntentDeterministic(query) {
  const text = String(query || "");
  const lower = text.toLowerCase();

  let age = null;
  const ageMatch =
    text.match(/\b(\d{1,3})\s*[-\s]?year[-\s]?old\b/i) ||
    text.match(/\bage\s*(?:is|:)?\s*(\d{1,3})\b/i) ||
    text.match(/\b(\d{1,3})\s*yrs?\b/i);
  if (ageMatch) {
    const parsedAge = Number(ageMatch[1]);
    if (parsedAge >= 0 && parsedAge <= 120) age = parsedAge;
  }

  let annualIncome = null;
  const lakhMatch = text.match(/(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(?:lakh|lac|l)\b/i);
  if (lakhMatch) {
    annualIncome = Math.round(Number(lakhMatch[1]) * 100000);
  } else {
    const inrMatch = text.match(
      /(?:income(?:\s+is)?\s*(?:around|about|below|under)?\s*|₹\s*|rs\.?\s*|inr\s*)(\d[\d,]{3,})/i
    );
    if (inrMatch) {
      const parsedInc = Number(inrMatch[1].replace(/,/g, ""));
      if (!Number.isNaN(parsedInc) && parsedInc >= 0) annualIncome = parsedInc;
    }
  }

  let gender = null;
  if (/\b(female|woman|women|girl)\b/i.test(lower)) gender = "Female";
  else if (/\b(male|man|men|boy)\b/i.test(lower)) gender = "Male";

  let category = null;
  if (/\bobc\b/i.test(lower)) category = "OBC";
  else if (/\bsc\b/i.test(lower)) category = "SC";
  else if (/\bst\b/i.test(lower)) category = "ST";
  else if (/\bews\b/i.test(lower)) category = "EWS";
  else if (/\bgeneral\b/i.test(lower)) category = "General";
  else if (/\bminority\b/i.test(lower)) category = "Minority";

  let education = null;
  if (/\b(phd|doctorate)\b/i.test(lower)) education = "Doctorate";
  else if (/\b(postgraduate|post[-\s]?grad|master'?s|m\.?tech|mba|m\.?sc|m\.?a)\b/i.test(lower))
    education = "Postgraduate";
  else if (/\b(undergraduate|college|bachelor|b\.?tech|b\.?sc|b\.?com|b\.?a|degree)\b/i.test(lower))
    education = "Undergraduate";
  else if (/\b(12th|class\s*12|higher\s*secondary)\b/i.test(lower))
    education = "12th Pass";
  else if (/\b(10th|class\s*10|matric)\b/i.test(lower))
    education = "10th Pass";

  let occupation = null;
  if (/\b(student|studying|college|school)\b/i.test(lower)) occupation = "Student";
  else if (/\b(farmer|farming|kisan|agriculture)\b/i.test(lower)) occupation = "Farmer";
  else if (/\b(street\s*vendor|vendor)\b/i.test(lower)) occupation = "Street Vendor";
  else if (/\b(self[-\s]?employed|entrepreneur|business\s*owner|shopkeeper)\b/i.test(lower))
    occupation = "Self-employed";
  else if (/\b(unorganized|gig\s*worker|migrant\s*worker|daily\s*wage)\b/i.test(lower))
    occupation = "Unorganized Sector Worker";
  else if (/\b(unemployed|jobless|job\s*seeker)\b/i.test(lower)) occupation = "Unemployed";
  else if (/\b(salaried|employee)\b/i.test(lower)) occupation = "Salaried";
  else if (/\b(homemaker|housewife)\b/i.test(lower)) occupation = "Homemaker";

  let state = null;
  for (const s of INDIAN_STATES) {
    if (lower.includes(s.toLowerCase())) {
      state = s;
      break;
    }
  }

  const categories = [];
  for (const rule of CATEGORY_KEYWORD_RULES) {
    if (rule.patterns.some((p) => p.test(text))) {
      categories.push(rule.category);
    }
  }

  const tokens = lower
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));

  const keywords = [...new Set(tokens)].slice(0, 8);

  return {
    age,
    gender,
    state,
    annualIncome,
    occupation,
    category,
    education,
    categories,
    keywords,
    missingContext: [],
  };
}

function sanitizeExtractedIntent(aiRaw, deterministic) {
  const safe = { ...deterministic };
  if (!aiRaw || typeof aiRaw !== "object") return safe;

  if (typeof aiRaw.age === "number" && aiRaw.age >= 0 && aiRaw.age <= 120) {
    safe.age = Math.round(aiRaw.age);
  }
  if (
    typeof aiRaw.annualIncome === "number" &&
    aiRaw.annualIncome >= 0 &&
    Number.isFinite(aiRaw.annualIncome)
  ) {
    safe.annualIncome = Math.round(aiRaw.annualIncome);
  }
  if (
    typeof aiRaw.gender === "string" &&
    ["Male", "Female", "Other"].includes(aiRaw.gender.trim())
  ) {
    safe.gender = aiRaw.gender.trim();
  }
  if (typeof aiRaw.state === "string" && aiRaw.state.trim().length > 1) {
    safe.state = aiRaw.state.trim().slice(0, 60);
  }
  if (
    typeof aiRaw.occupation === "string" &&
    aiRaw.occupation.trim().length > 1
  ) {
    safe.occupation = aiRaw.occupation.trim().slice(0, 60);
  }
  if (typeof aiRaw.category === "string" && aiRaw.category.trim().length > 1) {
    safe.category = aiRaw.category.trim().slice(0, 40);
  }
  if (
    typeof aiRaw.education === "string" &&
    ALLOWED_EDUCATION.includes(aiRaw.education.trim())
  ) {
    safe.education = aiRaw.education.trim();
  }

  if (Array.isArray(aiRaw.categories)) {
    const validCats = aiRaw.categories
      .filter((c) => typeof c === "string" && ALLOWED_CATEGORIES.includes(c.trim()))
      .map((c) => c.trim());
    safe.categories = [...new Set([...safe.categories, ...validCats])];
  }

  if (Array.isArray(aiRaw.keywords)) {
    const validKeywords = aiRaw.keywords
      .filter((k) => typeof k === "string" && k.trim().length >= 2)
      .map((k) => k.trim().toLowerCase().slice(0, 40));
    safe.keywords = [...new Set([...safe.keywords, ...validKeywords])].slice(0, 10);
  }

  if (Array.isArray(aiRaw.missingContext)) {
    safe.missingContext = aiRaw.missingContext
      .filter((m) => typeof m === "string" && m.trim().length > 0)
      .map((m) => m.trim().slice(0, 60))
      .slice(0, 6);
  }

  return safe;
}

function buildEffectiveProfile(savedUser, intent) {
  const user = savedUser || {};
  const merged = {
    age: intent.age !== null && intent.age !== undefined ? intent.age : user.age,
    gender: intent.gender || user.gender || undefined,
    state: intent.state || user.state || undefined,
    annualIncome:
      intent.annualIncome !== null && intent.annualIncome !== undefined
        ? intent.annualIncome
        : user.annualIncome,
    occupation: intent.occupation || user.occupation || undefined,
    category: intent.category || user.category || undefined,
    education: intent.education || user.education || undefined,
    residenceType: user.residenceType || undefined,
    isBpl: typeof user.isBpl === "boolean" ? user.isBpl : undefined,
    isMinority: typeof user.isMinority === "boolean" ? user.isMinority : undefined,
    hasDisability: typeof user.hasDisability === "boolean" ? user.hasDisability : undefined,
    disabilityPercentage:
      user.disabilityPercentage !== undefined && user.disabilityPercentage !== null
        ? user.disabilityPercentage
        : undefined,
  };

  const missingProfileFields = [];
  if (merged.age === undefined || merged.age === null) missingProfileFields.push("Age");
  if (!merged.gender) missingProfileFields.push("Gender");
  if (!merged.state) missingProfileFields.push("State");
  if (merged.annualIncome === undefined || merged.annualIncome === null)
    missingProfileFields.push("Annual income");
  if (!merged.occupation) missingProfileFields.push("Occupation");
  if (!merged.category) missingProfileFields.push("Category");
  if (!merged.education) missingProfileFields.push("Education");

  return { merged, missingProfileFields };
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function scoreSchemeRelevance(scheme, intent, evaluation) {
  let relevance = 0;

  const schemeCats = Array.isArray(scheme.category)
    ? scheme.category
    : [scheme.category].filter(Boolean);

  for (const cat of intent.categories || []) {
    if (schemeCats.includes(cat)) {
      relevance += 40;
    }
  }

  const haystack = [
    scheme.name || "",
    scheme.department || "",
    scheme.estimatedBenefit || "",
    scheme.description?.shortDescription || "",
    scheme.description?.fullDescription || "",
    ...(scheme.tags || []),
    ...(scheme.eligibility?.occupations || []),
  ]
    .join(" ")
    .toLowerCase();

  for (const kw of intent.keywords || []) {
    if (haystack.includes(kw.toLowerCase())) {
      relevance += 15;
    }
  }

  // Require at least one category or keyword relevance signal when query has intent terms
  if (relevance === 0) {
    return 0;
  }

  if (evaluation.eligibilityCompatibility === ELIGIBILITY_LABELS.ELIGIBLE) {
    relevance += 35;
  } else if (
    evaluation.eligibilityCompatibility === ELIGIBILITY_LABELS.POTENTIALLY_ELIGIBLE
  ) {
    relevance += 30;
  } else if (
    evaluation.eligibilityCompatibility === ELIGIBILITY_LABELS.INSUFFICIENT_INFO
  ) {
    relevance += 10;
  } else {
    relevance -= 20;
  }

  return relevance;
}

async function findCandidateSchemes(intent, effectiveProfile) {
  const orConditions = [];

  if (intent.categories.length > 0) {
    orConditions.push({ category: { $in: intent.categories } });
  }

  for (const kw of intent.keywords.slice(0, 6)) {
    const safeRegex = new RegExp(escapeRegex(kw), "i");
    orConditions.push({ name: safeRegex });
    orConditions.push({ tags: safeRegex });
    orConditions.push({ "description.shortDescription": safeRegex });
    orConditions.push({ "eligibility.occupations": safeRegex });
  }

  if (orConditions.length === 0) {
    return { openCandidates: [], closedCandidates: [] };
  }

  const queryFilter = {
    $and: [
      { $or: orConditions },
      { "sourceVerification.verificationStatus": "verified" },
    ],
  };

  const rawSchemes = await Scheme.find(queryFilter).limit(30).lean();

  const evaluated = rawSchemes
    .filter((scheme) => normalizeVerificationStatus(scheme) === "verified")
    .map((scheme) => {
      const availability = classifySchemeAvailability(scheme);
      const evaluation = evaluateSchemeEligibilityDetailed(
        effectiveProfile,
        scheme
      );
      const score = scoreSchemeRelevance(scheme, intent, evaluation);
      return { scheme, evaluation, availability, score };
    })
    .filter((item) => item.score > 0);

  evaluated.sort((a, b) => b.score - a.score);

  const openEvaluated = evaluated.filter((item) => item.availability.isOpen);
  const closedEvaluated = evaluated.filter((item) => !item.availability.isOpen);

  // Prefer compatible / potentially eligible open schemes if present; only keep top 6
  const openCompatible = openEvaluated.filter(
    (item) =>
      item.evaluation.eligibilityCompatibility !== ELIGIBILITY_LABELS.NOT_ELIGIBLE
  );
  const openCandidates =
    openCompatible.length > 0
      ? openCompatible.slice(0, 6)
      : openEvaluated.slice(0, 4);

  const closedCandidates = closedEvaluated.slice(0, 3);

  return { openCandidates, closedCandidates };
}

function validateDiscoveryExplanations(aiData, candidates) {
  if (!aiData || typeof aiData !== "object") return null;
  if (typeof aiData.summary !== "string" || !aiData.summary.trim()) return null;

  const allowedIds = new Set(candidates.map((c) => String(c.scheme._id)));
  const explanationsById = new Map();

  if (Array.isArray(aiData.explanations)) {
    for (const item of aiData.explanations) {
      if (
        item &&
        typeof item.schemeId === "string" &&
        allowedIds.has(item.schemeId) &&
        typeof item.matchExplanation === "string" &&
        item.matchExplanation.trim()
      ) {
        explanationsById.set(
          item.schemeId,
          item.matchExplanation.trim().slice(0, 600)
        );
      }
    }
  }

  const followUpQuestions = Array.isArray(aiData.followUpQuestions)
    ? aiData.followUpQuestions
        .filter((q) => typeof q === "string" && q.trim().length > 0)
        .map((q) => q.trim().slice(0, 180))
        .slice(0, 3)
    : [];

  return {
    summary: aiData.summary.trim().slice(0, 600),
    followUpQuestions,
    explanationsById,
  };
}

function buildUserFingerprint(user) {
  if (!user) return "anon";
  return [
    user._id,
    user.age ?? "",
    user.gender ?? "",
    user.state ?? "",
    user.annualIncome ?? "",
    user.occupation ?? "",
    user.category ?? "",
    user.education ?? "",
    user.residenceType ?? "",
    user.isBpl ?? "",
    user.isMinority ?? "",
    user.hasDisability ?? "",
    user.disabilityPercentage ?? "",
  ].join("|");
}

async function discoverSchemesWithAi({
  query,
  userId,
  language = "English",
}) {
  const cleanQuery = String(query || "").trim();
  const savedUser = userId
    ? await User.findById(userId).select("-password").lean()
    : null;

  const cacheKey = crypto
    .createHash("sha256")
    .update(
      `${cleanQuery.toLowerCase()}::${buildUserFingerprint(savedUser)}::${language}`
    )
    .digest("hex");

  const cached = aiCache.get(`discover:${cacheKey}`);
  if (cached) {
    return { ...cached, cached: true };
  }

  const deterministicIntent = extractIntentDeterministic(cleanQuery);
  const profileSummary = {
    age: savedUser?.age ?? null,
    gender: savedUser?.gender || null,
    state: savedUser?.state || null,
    annualIncome: savedUser?.annualIncome ?? null,
    occupation: savedUser?.occupation || null,
    category: savedUser?.category || null,
    education: savedUser?.education || null,
  };

  let aiUsed = false;
  let fallbackUsed = false;
  let fallbackReason = null;
  let intent = deterministicIntent;

  // Step 1: AI query understanding (falls back gracefully to deterministic extraction)
  const extractPrompt = buildQueryExtractionPrompt({
    query: cleanQuery,
    profileSummary,
    language,
  });
  const extractRes = await aiProvider.generateJson({
    ...extractPrompt,
    maxOutputTokens: 350,
  });

  if (extractRes.ok) {
    intent = sanitizeExtractedIntent(extractRes.data, deterministicIntent);
    aiUsed = true;
  } else {
    fallbackUsed = true;
    fallbackReason = extractRes.reason || "ai_unavailable";
  }

  const { merged: effectiveProfile, missingProfileFields } =
    buildEffectiveProfile(savedUser, intent);

  // Step 2 & 3: Retrieve verified & active schemes from MongoDB and run deterministic eligibility engine
  const { openCandidates: candidates, closedCandidates } =
    await findCandidateSchemes(intent, effectiveProfile);

  const mappedClosedSchemes = closedCandidates.map(({ scheme, availability }) => ({
    schemeId: String(scheme._id),
    name: scheme.name,
    estimatedBenefit: scheme.estimatedBenefit,
    category: scheme.category,
    department: scheme.department,
    availabilityStatus: availability.availabilityStatus,
    closedReason: availability.reason,
    endDate: scheme.application?.endDate || null,
    applicationPortal: scheme.officialLinks?.applicationPortal || "",
  }));

  if (candidates.length === 0) {
    const emptyResult = {
      query: cleanQuery,
      extractedCriteria: {
        age: effectiveProfile.age ?? null,
        gender: effectiveProfile.gender || null,
        state: effectiveProfile.state || null,
        annualIncome: effectiveProfile.annualIncome ?? null,
        occupation: effectiveProfile.occupation || null,
        category: effectiveProfile.category || null,
        education: effectiveProfile.education || null,
        categories: intent.categories,
        keywords: intent.keywords,
      },
      missingInformation: missingProfileFields,
      summary:
        mappedClosedSchemes.length > 0
          ? "No currently open schemes matched your search, though closed or upcoming schemes were found below."
          : "No government schemes in ClaimIt matched your current description. Try mentioning broader categories such as education, farmers, healthcare, housing, business, or employment.",
      followUpQuestions: [
        "Which type of support are you looking for (scholarship, health cover, loan, pension, or housing)?",
        "What is your occupation and state of residence?",
      ],
      schemes: [],
      closedOrExpiredSchemes: mappedClosedSchemes,
      aiUsed,
      fallbackUsed,
      fallbackReason,
      cached: false,
      disclaimer: AI_DISCLAIMER,
    };
    return emptyResult;
  }

  // Step 4: AI explanation of verified DB candidates (only if extraction succeeded or AI available)
  let validatedAi = null;
  if (!fallbackUsed) {
    const explainPrompt = buildDiscoveryExplanationPrompt({
      query: cleanQuery,
      effectiveProfile,
      candidates,
      language,
    });
    const explainRes = await aiProvider.generateJson({
      ...explainPrompt,
      maxOutputTokens: 900,
    });

    if (explainRes.ok) {
      validatedAi = validateDiscoveryExplanations(explainRes.data, candidates);
      if (validatedAi) {
        aiUsed = true;
      } else {
        fallbackUsed = true;
        fallbackReason = "invalid_ai_output";
      }
    } else {
      fallbackUsed = true;
      fallbackReason = explainRes.reason || "ai_unavailable";
      aiUsed = false;
    }
  }

  const results = candidates.map(({ scheme, evaluation }) => {
    const schemeId = String(scheme._id);
    const aiMatchExplanation = validatedAi?.explanationsById?.get(schemeId);

    return {
      schemeId,
      name: scheme.name,
      estimatedBenefit: scheme.estimatedBenefit,
      category: scheme.category,
      department: scheme.department,
      applicationStatus: scheme.application?.status || "Active",
      verificationStatus: normalizeVerificationStatus(scheme),
      lastVerifiedDate:
        scheme.sourceVerification?.lastVerifiedDate ||
        scheme.sourceVerification?.verifiedAt ||
        null,
      processingTime: scheme.application?.processingTime || null,
      eligibilityCompatibility: evaluation.eligibilityCompatibility,
      matchExplanation:
        aiMatchExplanation ||
        buildDeterministicMatchExplanation(scheme, evaluation),
      matchedCriteria: evaluation.matchedCriteria,
      failedCriteria: evaluation.failedCriteria || evaluation.unmatchedCriteria,
      unmatchedCriteria: evaluation.unmatchedCriteria,
      importantConditions: [
        ...evaluation.importantConditions,
        ...evaluation.manualVerificationConditions,
      ],
      unverifiedConditions:
        evaluation.unverifiedConditions || evaluation.manualVerificationConditions,
      officialVerificationRequirements:
        evaluation.officialVerificationRequirements ||
        evaluation.manualVerificationConditions,
      manualVerificationConditions: evaluation.manualVerificationConditions,
      matchedIncomeTier: evaluation.matchedIncomeTier || null,
      missingInformation: evaluation.missingInformation,
      requiredDocuments: scheme.requiredDocuments || [],
      applicationPortal: scheme.officialLinks?.applicationPortal || "",
    };
  });

  const compatibleCount = results.filter(
    (r) =>
      r.eligibilityCompatibility === ELIGIBILITY_LABELS.ELIGIBLE ||
      r.eligibilityCompatibility === ELIGIBILITY_LABELS.POTENTIALLY_ELIGIBLE
  ).length;

  const deterministicSummary =
    compatibleCount > 0
      ? `Found ${results.length} relevant scheme${
          results.length === 1 ? "" : "s"
        } in ClaimIt (${compatibleCount} compatible or potentially eligible based on available details).`
      : `Found ${results.length} scheme${
          results.length === 1 ? "" : "s"
        } related to your search. Review the eligibility conditions and missing details below.`;

  const deterministicFollowUps =
    missingProfileFields.length > 0
      ? [
          `Provide your ${missingProfileFields
            .slice(0, 3)
            .join(", ")} to refine eligibility checks.`,
        ]
      : [];

  const finalPayload = {
    query: cleanQuery,
    extractedCriteria: {
      age: effectiveProfile.age ?? null,
      gender: effectiveProfile.gender || null,
      state: effectiveProfile.state || null,
      annualIncome: effectiveProfile.annualIncome ?? null,
      occupation: effectiveProfile.occupation || null,
      category: effectiveProfile.category || null,
      education: effectiveProfile.education || null,
      categories: intent.categories,
      keywords: intent.keywords,
    },
    missingInformation: missingProfileFields,
    summary: validatedAi?.summary || deterministicSummary,
    followUpQuestions:
      validatedAi?.followUpQuestions?.length > 0
        ? validatedAi.followUpQuestions
        : deterministicFollowUps,
    schemes: results,
    closedOrExpiredSchemes: mappedClosedSchemes,
    aiUsed,
    fallbackUsed,
    fallbackReason,
    cached: false,
    disclaimer: AI_DISCLAIMER,
  };

  if (aiUsed && !fallbackUsed) {
    aiCache.set(`discover:${cacheKey}`, finalPayload);
  }

  return finalPayload;
}

module.exports = {
  discoverSchemesWithAi,
  _internal: {
    extractIntentDeterministic,
    sanitizeExtractedIntent,
    buildEffectiveProfile,
    validateDiscoveryExplanations,
  },
};
