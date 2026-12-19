const mongoose = require("mongoose");
const Scheme = require("../../models/Scheme.model");
const { INTENTS } = require("./ai.intent.service");
const {
  _internal: { extractIntentDeterministic },
} = require("./ai.schemeDiscovery.service");
const {
  normalizeVerificationStatus,
  isDiscoverableCatalogScheme,
  classifySchemeAvailability,
  evaluateSchemeEligibilityDetailed,
} = require("./ai.eligibilityEvaluation.helper");

const SCHEME_ALIAS_PATTERNS = [
  { pattern: /\bpm[-\s]?kisan\b|\bkisan\s+samman\b/i, query: "PM Kisan" },
  { pattern: /\bayushman\b|\bpm[-\s]?jay\b/i, query: "Ayushman Bharat" },
  { pattern: /\bpmay\b|\bawas\s+yojana\b/i, query: "Awas Yojana" },
  { pattern: /\bsukanya\b/i, query: "Sukanya Samriddhi" },
  { pattern: /\bnational\s+scholarship\b|\bnsp\b/i, query: "National Scholarship" },
  { pattern: /\batal\s+pension\b|\bapy\b/i, query: "Atal Pension" },
  { pattern: /\bujjwala\b|\bpmuy\b/i, query: "Ujjwala" },
  { pattern: /\bsvanidhi\b/i, query: "SVANidhi" },
  { pattern: /\bmudra\b|\bpmmy\b/i, query: "Mudra" },
  { pattern: /\bskill\s+india\b|\bpmkvy\b/i, query: "Skill India" },
  { pattern: /\be[-\s]?shram\b|\beshram\b/i, query: "e-Shram" },
  { pattern: /\bpmksy\b|\bper\s+drop\s+more\s+crop\b|\bpdmc\b/i, query: "Per Drop More Crop" },
  { pattern: /\bkisan\s+credit\s+card\b|\bkcc\b/i, query: "Kisan Credit Card" },
  { pattern: /\bbagwani\b|\bcluster\s+mei\b|\bcmbky\b/i, query: "Cluster Mei Bagwani" },
  { pattern: /\bkisan\s+parivahan\b|\bkpyg\b/i, query: "Kisan Parivahan" },
  { pattern: /\bpmay[-\s]?u\s*2\.?0\b|\burban\s*2\.?0\b/i, query: "Urban 2.0" },
  { pattern: /\bsambal\b|\bjankalyan\b/i, query: "Sambal 2.0" },
];

const DOCUMENT_GUIDANCE_MAP = [
  {
    pattern: /aadhaar/i,
    purpose: "Used for identity and Aadhaar-linked DBT/e-KYC verification.",
    prepTip: "Keep your Aadhaar number and linked mobile number active for OTP verification.",
  },
  {
    pattern: /income\s*certificate/i,
    purpose: "Verifies that annual household income falls within the scheme's eligibility threshold.",
    prepTip: "Obtain a valid income certificate from your local Tehsildar/revenue office or state e-District portal.",
  },
  {
    pattern: /land\s*ownership|land\s*records/i,
    purpose: "Confirms cultivable landholding details for farmer support schemes.",
    prepTip: "Keep updated RoR / Khatauni / land mutation records ready.",
  },
  {
    pattern: /bank\s*(?:account\s*)?passbook|bank\s*statement/i,
    purpose: "Required for Direct Benefit Transfer (DBT) or loan/financial processing.",
    prepTip: "Ensure your bank account is active and seeded with Aadhaar where required.",
  },
  {
    pattern: /mark\s*sheet|bonafide|educational/i,
    purpose: "Verifies current academic enrollment and qualifying marks.",
    prepTip: "Request a signed bonafide certificate from your school/college and keep mark sheets ready.",
  },
  {
    pattern: /ration\s*card|bpl/i,
    purpose: "Verifies family household grouping or BPL category status.",
    prepTip: "Ensure family member details on the ration card are up to date.",
  },
  {
    pattern: /pan\s*card|business\s*plan/i,
    purpose: "Supports identity/tax KYC and business viability assessment for enterprise loans.",
    prepTip: "Prepare a clear summary of business activity, cost estimates, and PAN details.",
  },
  {
    pattern: /vending\s*certificate|letter\s*of\s*recommendation/i,
    purpose: "Confirms active urban street vending livelihood.",
    prepTip: "Apply for a Vending Certificate or LoR through your municipal ULB / Town Vending Committee.",
  },
  {
    pattern: /birth\s*certificate/i,
    purpose: "Verifies the child's age eligibility.",
    prepTip: "Keep the municipal/hospital birth certificate ready.",
  },
  {
    pattern: /passport\s*size\s*photograph|address\s*proof/i,
    purpose: "Required for applicant identification and residential verification.",
    prepTip: "Keep recent passport photos and valid address proof copies ready.",
  },
];

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getDocumentGuidance(docName, checklistStatus = null) {
  const matched = DOCUMENT_GUIDANCE_MAP.find((r) => r.pattern.test(docName));
  const isConditional =
    /\b(?:if applicable|where applicable|for loan limit|above ₹)\b/i.test(
      docName
    );
  return {
    name: docName,
    isOfficialRecord: true,
    isConditional,
    purpose:
      matched?.purpose ||
      "Listed in ClaimIt's scheme record; confirm exact format and applicability on the official scheme portal.",
    preparationGuidance:
      matched?.prepTip ||
      "General tip: check exact format and attestation rules on the official scheme portal.",
    checklistStatus,
  };
}

async function findSchemesByTextTerms(terms = [], limit = 6) {
  const orConditions = [];
  for (const term of terms.slice(0, 8)) {
    if (!term || term.length < 2) continue;
    const regex = new RegExp(escapeRegex(term), "i");
    orConditions.push({ name: regex });
    orConditions.push({ tags: regex });
    orConditions.push({ "description.shortDescription": regex });
  }

  if (orConditions.length === 0) return [];
  return Scheme.find({ $or: orConditions }).limit(limit).lean();
}

async function resolveTargetSchemes({
  message,
  intent,
  comparisonTargets = [],
  hasDeicticReference = false,
  explicitSchemeId = null,
  activeSchemeIds = [],
  safeProfile = {},
  claimsContext = { claims: [] },
}) {
  // 1. Explicit schemeId from request
  if (explicitSchemeId && mongoose.isValidObjectId(explicitSchemeId)) {
    const scheme = await Scheme.findById(explicitSchemeId).lean();
    if (scheme) {
      return {
        schemes: [scheme],
        unmatchedSchemeNames: [],
        hasExplicitTarget: true,
      };
    }
  }

  // 2. Scheme comparison targets
  if (intent === INTENTS.SCHEME_COMPARISON) {
    const found = [];
    const seenIds = new Set();
    const unmatchedSchemeNames = [];

    const targets =
      comparisonTargets.length >= 2 ? comparisonTargets : [];

    for (const target of targets) {
      const alias = SCHEME_ALIAS_PATTERNS.find((a) => a.pattern.test(target));
      const searchPhrase = alias ? alias.query : target;
      const matches = await findSchemesByTextTerms([searchPhrase], 2);

      if (matches.length > 0) {
        for (const m of matches) {
          const id = String(m._id);
          if (!seenIds.has(id)) {
            seenIds.add(id);
            found.push(m);
            break;
          }
        }
      } else {
        unmatchedSchemeNames.push(target);
      }
    }

    // Fallback to active conversation schemes if user said "compare these two"
    if (found.length < 2 && activeSchemeIds.length > 0) {
      const activeDocs = await Scheme.find({
        _id: { $in: activeSchemeIds.slice(0, 3) },
      }).lean();
      for (const s of activeDocs) {
        const id = String(s._id);
        if (!seenIds.has(id)) {
          seenIds.add(id);
          found.push(s);
        }
      }
    }

    if (targets.length < 2 && found.length === 0 && unmatchedSchemeNames.length === 0) {
      return {
        schemes: [],
        unmatchedSchemeNames: [],
        hasExplicitTarget: false,
        ambiguousComparison: true,
      };
    }

    return {
      schemes: found.slice(0, 3),
      unmatchedSchemeNames,
      hasExplicitTarget: true,
    };
  }

  // 3. Named scheme aliases in message
  const matchedAliases = SCHEME_ALIAS_PATTERNS.filter((a) =>
    a.pattern.test(message)
  ).map((a) => a.query);

  if (matchedAliases.length > 0) {
    const aliasSchemes = await findSchemesByTextTerms(matchedAliases, 4);
    if (aliasSchemes.length > 0) {
      return {
        schemes: aliasSchemes,
        unmatchedSchemeNames: [],
        hasExplicitTarget: true,
      };
    }
  }

  // 4. Follow-up or single-scheme question referencing active conversation schemes
  if (hasDeicticReference && activeSchemeIds.length === 0) {
    return {
      schemes: [],
      unmatchedSchemeNames: [],
      hasExplicitTarget: false,
      ambiguousReference: true,
    };
  }

  if (
    (intent === INTENTS.FOLLOW_UP_QUESTION ||
      intent === INTENTS.DOCUMENT_REQUIREMENTS ||
      intent === INTENTS.ELIGIBILITY_QUESTION ||
      intent === INTENTS.APPLICATION_GUIDANCE) &&
    activeSchemeIds.length > 0
  ) {
    const activeSchemes = await Scheme.find({
      _id: { $in: activeSchemeIds.slice(0, 3) },
    }).lean();
    if (activeSchemes.length > 0) {
      // Only use active schemes if message is a deictic follow-up or didn't name a completely different topic
      const detIntent = extractIntentDeterministic(message);
      if (
        hasDeicticReference ||
        (detIntent.categories.length === 0 && detIntent.keywords.length <= 4)
      ) {
        return {
          schemes: activeSchemes,
          unmatchedSchemeNames: [],
          hasExplicitTarget: true,
        };
      }
    }
  }

  // 5. General / Discovery / Profile-aware retrieval from MongoDB
  const FILLER_WORDS = new Set([
    "suitable",
    "profile",
    "benefits",
    "benefit",
    "available",
    "check",
    "show",
    "list",
    "options",
    "best",
    "good",
    "tell",
    "about",
    "explain",
    "detail",
    "details",
    "compare",
    "which",
    "what",
    "get",
    "can",
  ]);
  const det = extractIntentDeterministic(message);
  if (det.isGovernmentSchemeQuery === false && intent !== INTENTS.MY_CLAIMS_QUERY) {
    return {
      schemes: [],
      unmatchedSchemeNames: [],
      hasExplicitTarget: false,
      isOffTopic: true,
    };
  }
  const meaningfulKeywords = det.keywords.filter((kw) => !FILLER_WORDS.has(kw));
  const orConditions = [];

  if (det.categories.length > 0) {
    orConditions.push({ category: { $in: det.categories } });
  }

  for (const kw of meaningfulKeywords.slice(0, 6)) {
    const regex = new RegExp(escapeRegex(kw), "i");
    orConditions.push({ name: regex });
    orConditions.push({ tags: regex });
    orConditions.push({ "description.shortDescription": regex });
    orConditions.push({ "eligibility.occupations": regex });
  }

  // If user asks "Find schemes suitable for my profile" without specific keywords,
  // use safeProfile occupation / interestedCategories / state to retrieve relevant schemes.
  if (orConditions.length === 0) {
    if (safeProfile.interestedCategories?.length > 0) {
      orConditions.push({
        category: { $in: safeProfile.interestedCategories },
      });
    }
    if (safeProfile.occupation) {
      const occRegex = new RegExp(escapeRegex(safeProfile.occupation), "i");
      orConditions.push({ "eligibility.occupations": occRegex });
      orConditions.push({ tags: occRegex });
    }
    // Generic discovery fallback: strictly verified + active featured schemes only
    if (orConditions.length === 0 && intent === INTENTS.SCHEME_DISCOVERY) {
      const featured = await Scheme.find({
        "application.status": "Active",
        "sourceVerification.verificationStatus": "verified",
      })
        .sort({ featured: -1, createdAt: -1 })
        .limit(6)
        .lean();
      return {
        schemes: featured,
        unmatchedSchemeNames: [],
        hasExplicitTarget: false,
      };
    }
  }

  if (orConditions.length === 0) {
    // Fallback to user's tracked schemes if relevant
    const trackedIds = (claimsContext.claims || [])
      .map((c) => c.schemeId)
      .filter(Boolean);
    if (trackedIds.length > 0 && intent === INTENTS.DOCUMENT_REQUIREMENTS) {
      const trackedSchemes = await Scheme.find({ _id: { $in: trackedIds.slice(0, 3) } }).lean();
      return {
        schemes: trackedSchemes,
        unmatchedSchemeNames: [],
        hasExplicitTarget: true,
      };
    }
    return {
      schemes: [],
      unmatchedSchemeNames: [],
      hasExplicitTarget: false,
    };
  }

  const candidates = await Scheme.find({ $or: orConditions }).limit(100).lean();
  // Named scheme inquiry (e.g., "Explain <scheme name>") matches by name -> treat as explicit target only if name actually matches meaningful keywords
  const hasExplicitNameMatch =
    intent === INTENTS.GENERAL_SCHEME_INFORMATION &&
    candidates.some((c) =>
      meaningfulKeywords.some((kw) => c.name.toLowerCase().includes(kw))
    );

  return {
    schemes: candidates,
    unmatchedSchemeNames: [],
    hasExplicitTarget: hasExplicitNameMatch,
  };
}

function buildHypotheticalIncomeNotes(selectedItems, safeProfile) {
  const notes = [];
  for (const item of selectedItems.slice(0, 3)) {
    const e = item.scheme.eligibility || {};
    const maxInc = e.maxAnnualIncome;
    const minInc = e.minAnnualIncome;
    const otherFailures = (item.evaluation.unmatchedCriteria || []).filter(
      (u) => !/income/i.test(u)
    );
    if (typeof maxInc === "number") {
      const wouldFix =
        item.evaluation.eligibilityCompatibility === "Not Eligible" &&
        otherFailures.length === 0;
      const limitStr = `₹${maxInc.toLocaleString("en-IN")}`;
      if (typeof safeProfile.annualIncome === "number" && safeProfile.annualIncome > maxInc) {
        notes.push(
          wouldFix
            ? `${item.scheme.name}: Has a mandatory income ceiling of ${limitStr}. If annual household income were at or below ${limitStr}, the income condition would pass (remaining checks still apply).`
            : `${item.scheme.name}: Has an income ceiling of ${limitStr}. Lowering income to or below ${limitStr} would satisfy the income rule, though other unmet conditions still prevent eligibility (${otherFailures.join("; ")}).`
        );
      } else {
        notes.push(
          `${item.scheme.name}: Requires annual income at or below ${limitStr}. Lowering income does not change other rules (${otherFailures.join("; ") || item.evaluation.eligibilityCompatibility}).`
        );
      }
    } else if (typeof minInc === "number") {
      notes.push(
        `${item.scheme.name}: Requires minimum annual income of ₹${minInc.toLocaleString("en-IN")}.`
      );
    } else {
      notes.push(
        `${item.scheme.name}: Has no numeric maximum annual income cap recorded in ClaimIt; other criteria determine eligibility (${otherFailures.join("; ") || item.evaluation.eligibilityCompatibility}).`
      );
    }
  }
  return notes;
}

async function retrieveChatContext({
  message,
  intent,
  comparisonTargets = [],
  hasDeicticReference = false,
  isHypothetical = false,
  explicitSchemeId = null,
  activeSchemeIds = [],
  safeProfile = {},
  claimsContext = { claims: [] },
}) {
  const det = extractIntentDeterministic(message);
  const {
    schemes: rawSchemes,
    unmatchedSchemeNames,
    hasExplicitTarget = false,
    ambiguousReference = false,
    ambiguousComparison = false,
    isOffTopic = false,
  } = await resolveTargetSchemes({
    message,
    intent,
    comparisonTargets,
    hasDeicticReference,
    explicitSchemeId,
    activeSchemeIds,
    safeProfile,
    claimsContext,
  });

  const claimsBySchemeId = new Map();
  for (const c of claimsContext.claims || []) {
    if (c.schemeId) claimsBySchemeId.set(c.schemeId, c);
  }

  const evaluatedAll = rawSchemes.map((scheme) => {
    const availability = classifySchemeAvailability(scheme);
    const evaluation = evaluateSchemeEligibilityDetailed(safeProfile, scheme);
    const verifStatus = normalizeVerificationStatus(scheme);
    const isNonVerified = verifStatus !== "verified";
    const isDiscoverable = isDiscoverableCatalogScheme(scheme);

    const trackedClaim = claimsBySchemeId.get(String(scheme._id)) || null;

    // Score for ranking discovery results using both verification/eligibility and query match
    let rankScore = 0;
    if (!isNonVerified) rankScore += 50;
    if (availability.isOpen) rankScore += 30;
    if (evaluation.eligibilityCompatibility === "Eligible") rankScore += 25;
    else if (evaluation.eligibilityCompatibility === "Potentially Eligible")
      rankScore += 20;
    else if (evaluation.eligibilityCompatibility === "Insufficient Information")
      rankScore += 10;
    else rankScore -= 25;

    const schemeCats = Array.isArray(scheme.category)
      ? scheme.category
      : [scheme.category].filter(Boolean);
    for (const cat of det.categories || []) {
      if (schemeCats.includes(cat)) rankScore += 35;
    }

    const nameLower = String(scheme.name || "").toLowerCase();
    const textLower = [
      nameLower,
      scheme.description?.shortDescription || "",
      ...(scheme.tags || []),
    ]
      .join(" ")
      .toLowerCase();
    for (const kw of det.keywords || []) {
      const k = kw.toLowerCase();
      if (nameLower.includes(k)) rankScore += 20;
      else if (textLower.includes(k)) rankScore += 10;
    }

    if (
      safeProfile.state &&
      Array.isArray(scheme.eligibility?.states) &&
      scheme.eligibility.states.some(
        (s) => String(s).toLowerCase() === String(safeProfile.state).toLowerCase()
      )
    ) {
      rankScore += 25;
    }

    return {
      scheme,
      availability,
      evaluation,
      verificationStatus: verifStatus,
      isNonVerified,
      isDiscoverable,
      trackedClaim,
      rankScore,
    };
  });

  evaluatedAll.sort((a, b) => b.rankScore - a.rankScore);

  // Exclude unflagged drafts, needs_review, incomplete, and closed records from open recommendations.
  // Prefer compatible open schemes ahead of Not Eligible ones, and include curated PDF-supported
  // schemes cleanly when fewer than 4 compatible verified matches exist.
  const openDiscoverable = evaluatedAll.filter(
    (item) => item.isDiscoverable && item.availability.isOpen
  );
  const openCompatible = openDiscoverable.filter(
    (item) => item.evaluation.eligibilityCompatibility !== "Not Eligible"
  );
  const openCompatibleVerified = openCompatible.filter((item) => !item.isNonVerified);

  let selectedItems;
  if (hasExplicitTarget) {
    selectedItems = evaluatedAll.slice(0, 4);
  } else if (openCompatibleVerified.length >= 4) {
    selectedItems = openCompatibleVerified.slice(0, 4);
  } else if (openCompatible.length > 0) {
    selectedItems = openCompatible.slice(0, 4);
  } else {
    selectedItems = openDiscoverable.slice(0, 4);
  }

  const hypotheticalNotes = isHypothetical
    ? buildHypotheticalIncomeNotes(selectedItems, safeProfile)
    : [];

  const closedOrUnverifiedNotes = [];
  if (!hasExplicitTarget) {
    for (const item of evaluatedAll) {
      if (!item.isDiscoverable) {
        closedOrUnverifiedNotes.push(
          `${item.scheme.name} was excluded from recommendations because its verification status is "${item.verificationStatus}".`
        );
      } else if (!item.availability.isOpen) {
        closedOrUnverifiedNotes.push(
          `${item.scheme.name} is currently ${item.availability.availabilityStatus} (${item.availability.reason}).`
        );
      }
    }
  }

  const schemeCards = selectedItems.map((item) => ({
    schemeId: String(item.scheme._id),
    name: item.scheme.name,
    shortDescription: item.scheme.description?.shortDescription || "",
    estimatedBenefit: item.scheme.estimatedBenefit,
    category: item.scheme.category || [],
    department: item.scheme.department,
    eligibilityCompatibility: item.evaluation.eligibilityCompatibility,
    availabilityStatus: item.availability.availabilityStatus,
    isOpen: item.availability.isOpen,
    closedReason: item.availability.reason || null,
    verificationStatus: item.verificationStatus,
    lastVerifiedDate:
      item.scheme.sourceVerification?.lastVerifiedDate ||
      item.scheme.sourceVerification?.verifiedAt ||
      null,
    applicationPortal: item.scheme.officialLinks?.applicationPortal || "",
    officialWebsite: item.scheme.officialLinks?.officialWebsite || "",
    requiredDocuments: item.scheme.requiredDocuments || [],
    processingTime: item.scheme.application?.processingTime || null,
    endDate: item.scheme.application?.endDate || null,
    evaluation: item.evaluation,
    trackedClaim: item.trackedClaim,
  }));

  // Build comparison table if SCHEME_COMPARISON
  let comparison = null;
  if (intent === INTENTS.SCHEME_COMPARISON && (schemeCards.length > 0 || unmatchedSchemeNames.length > 0)) {
    comparison = {
      schemes: schemeCards.map((c) => ({
        schemeId: c.schemeId,
        name: c.name,
        targetBeneficiaries:
          c.evaluation.importantConditions.length > 0
            ? c.evaluation.importantConditions.join("; ")
            : c.shortDescription || "Not specified",
        eligibility: c.eligibilityCompatibility,
        benefits: c.estimatedBenefit || "Not specified",
        requiredDocuments:
          c.requiredDocuments.length > 0
            ? c.requiredDocuments
            : ["Not specified in database"],
        applicationProcedure: c.processingTime
          ? `Apply via official portal (Est. processing: ${c.processingTime})`
          : "Apply via official government portal",
        applicationStatus: c.availabilityStatus,
        isOpen: c.isOpen,
        closedReason: c.closedReason || null,
        verificationStatus: c.verificationStatus,
        officialLink: c.applicationPortal || c.officialWebsite || "",
      })),
      missingSchemes: unmatchedSchemeNames,
    };
  }

  // Build document guidance if DOCUMENT_REQUIREMENTS
  let documentChecklist = null;
  if (intent === INTENTS.DOCUMENT_REQUIREMENTS && schemeCards.length > 0) {
    const primary = schemeCards[0];
    const trackedDocsMap = new Map();
    if (primary.trackedClaim) {
      for (const name of primary.trackedClaim.pendingDocuments || []) {
        trackedDocsMap.set(name.toLowerCase(), "Not Prepared");
      }
      for (const name of primary.trackedClaim.readyDocuments || []) {
        trackedDocsMap.set(name.toLowerCase(), "Ready");
      }
      for (const name of primary.trackedClaim.submittedDocuments || []) {
        trackedDocsMap.set(name.toLowerCase(), "Submitted");
      }
    }

    documentChecklist = {
      schemeId: primary.schemeId,
      schemeName: primary.name,
      verificationStatus: primary.verificationStatus,
      isTracked: Boolean(primary.trackedClaim),
      documents: primary.requiredDocuments.map((docName) =>
        getDocumentGuidance(
          docName,
          trackedDocsMap.get(docName.toLowerCase()) || null
        )
      ),
      unverifiedRequirements: [
        ...(primary.requiredDocuments.length === 0
          ? [
              "No official document checklist is stored in ClaimIt's database for this scheme; confirm required documents directly on the official portal.",
            ]
          : []),
        ...(primary.evaluation?.unverifiedConditions || []),
      ],
      generalGuidanceDisclaimer:
        "Document names come from ClaimIt's scheme record. Preparation tips are general guidance only; confirm exact document formats and conditional rules on the official portal.",
    };
  }

  return {
    schemeCards,
    comparison,
    documentChecklist,
    unmatchedSchemeNames,
    ambiguousReference,
    ambiguousComparison,
    isOffTopic,
    hypotheticalNotes,
    closedOrUnverifiedNotes: closedOrUnverifiedNotes.slice(0, 3),
  };
}

module.exports = {
  retrieveChatContext,
  getDocumentGuidance,
};
