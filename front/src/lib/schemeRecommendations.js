/**
 * Deterministic Smart Scheme Recommendation & Priority-Based Ranking Engine.
 *
 * IMPORTANT ARCHITECTURAL RULE:
 * - Zero AI / LLM API calls. Pure deterministic JavaScript logic.
 * - Does NOT determine eligibility — operates strictly on already-verified
 *   eligible schemes returned by the Eligibility Engine.
 * - Safely handles missing/optional scheme metadata without fabricating
 *   scores, deadlines, availability statuses, or benefit equivalences.
 */

export const PREFERENCE_OPTIONS = [
  {
    id: "financial_benefits",
    type: "preference",
    key: "financial_benefits",
    label: "Highest Financial Benefits",
    shortLabel: "Financial Benefits",
    description:
      "Prioritize schemes offering higher quantifiable direct financial assistance, scholarships, or subsidies.",
  },
  {
    id: "currently_open",
    type: "preference",
    key: "currently_open",
    label: "Currently Open",
    shortLabel: "Currently Open",
    description:
      "Prioritize schemes confirmed to be actively accepting applications.",
  },
  {
    id: "approaching_deadlines",
    type: "preference",
    key: "approaching_deadlines",
    label: "Approaching Deadlines",
    shortLabel: "Approaching Deadlines",
    description:
      "Prioritize schemes with verified upcoming application closing dates.",
  },
  {
    id: "available_anytime",
    type: "preference",
    key: "available_anytime",
    label: "Available Anytime",
    shortLabel: "Available Anytime",
    description:
      "Prioritize active schemes that do not have a restrictive closing deadline.",
  },
  {
    id: "easy_application",
    type: "preference",
    key: "easy_application",
    label: "Easy Application Process",
    shortLabel: "Easy Application",
    description:
      "Prioritize schemes with fewer required documents and shorter listed processing times.",
  },
  {
    id: "state_specific",
    type: "preference",
    key: "state_specific",
    label: "State-Specific Schemes",
    shortLabel: "State-Specific",
    description:
      "Prioritize schemes specifically applicable to your saved state without hiding central schemes.",
  },
];

/**
 * Actual categories present in ClaimIt's MongoDB Scheme collection.
 */
export const SCHEME_CATEGORY_OPTIONS = [
  "Education",
  "Students",
  "Farmers",
  "Healthcare",
  "Employment",
  "Business",
  "Women",
  "Senior Citizens",
  "Housing",
  "Disability",
];

export const COUNT_OPTIONS = [
  { value: 3, label: "Top 3" },
  { value: 5, label: "Top 5" },
  { value: 10, label: "Top 10" },
  { value: "all", label: "All Eligible" },
];

export const DEFAULT_TOP_N = 5;

const PREFERENCE_BY_ID = new Map(PREFERENCE_OPTIONS.map((p) => [p.id, p]));

function normalizeText(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function getSchemeCategories(scheme) {
  if (Array.isArray(scheme?.category)) {
    return scheme.category
      .map((c) => (typeof c === "string" ? c.trim() : ""))
      .filter(Boolean);
  }
  if (typeof scheme?.category === "string" && scheme.category.trim()) {
    return [scheme.category.trim()];
  }
  return [];
}

function getSchemeId(scheme, fallbackIndex = 0) {
  return String(
    scheme?.schemeId || scheme?._id || scheme?.id || `scheme-${fallbackIndex}`
  );
}

/**
 * Deduplicates eligible schemes and strictly excludes any record marked
 * `eligible === false` as a defensive safeguard.
 */
export function filterAndDeduplicateEligibleSchemes(schemes) {
  if (!Array.isArray(schemes)) return [];

  const seenIds = new Set();
  const clean = [];

  for (let i = 0; i < schemes.length; i += 1) {
    const scheme = schemes[i];
    if (!scheme || typeof scheme !== "object") continue;
    if (scheme.eligible === false) continue;

    const id = getSchemeId(scheme, i);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    clean.push(scheme);
  }

  return clean;
}

/**
 * Normalizes and validates user priority items into canonical descriptors.
 * Accepts either priority IDs (e.g. "financial_benefits", "category:Education")
 * or objects ({ id, type, key, category, label }).
 */
export function normalizePriorities(priorities) {
  if (!Array.isArray(priorities)) return [];

  const seen = new Set();
  const normalized = [];

  for (const item of priorities) {
    if (!item) continue;

    if (typeof item === "string") {
      const trimmed = item.trim();
      if (!trimmed) continue;

      if (PREFERENCE_BY_ID.has(trimmed)) {
        if (!seen.has(trimmed)) {
          seen.add(trimmed);
          normalized.push(PREFERENCE_BY_ID.get(trimmed));
        }
        continue;
      }

      const rawCat = trimmed.startsWith("category:")
        ? trimmed.slice("category:".length).trim()
        : trimmed;
      const matchedCat = SCHEME_CATEGORY_OPTIONS.find(
        (c) => c.toLowerCase() === rawCat.toLowerCase()
      );
      if (matchedCat) {
        const id = `category:${matchedCat}`;
        if (!seen.has(id)) {
          seen.add(id);
          normalized.push({
            id,
            type: "category",
            category: matchedCat,
            label: matchedCat,
            shortLabel: matchedCat,
          });
        }
      }
      continue;
    }

    if (typeof item === "object") {
      if (item.type === "category" || item.category) {
        const rawCat = String(item.category || item.label || "").trim();
        const matchedCat = SCHEME_CATEGORY_OPTIONS.find(
          (c) => c.toLowerCase() === rawCat.toLowerCase()
        );
        if (matchedCat) {
          const id = `category:${matchedCat}`;
          if (!seen.has(id)) {
            seen.add(id);
            normalized.push({
              id,
              type: "category",
              category: matchedCat,
              label: matchedCat,
              shortLabel: matchedCat,
            });
          }
        }
        continue;
      }

      const key = item.key || item.id;
      if (key && PREFERENCE_BY_ID.has(key) && !seen.has(key)) {
        seen.add(key);
        normalized.push(PREFERENCE_BY_ID.get(key));
      }
    }
  }

  return normalized;
}

/**
 * Extracts quantifiable Rupee amounts from `estimatedBenefit` using local
 * clause context so recurring cadences (/month, /year), one-time grants,
 * insurance covers, and loan limits are never conflated or mislabeled.
 */
export function parseBenefitMetadata(estimatedBenefit) {
  const text = typeof estimatedBenefit === "string" ? estimatedBenefit.trim() : "";
  if (!text) {
    return {
      modality: "non_comparable",
      comparableGroup: "non_comparable",
      amount: null,
      cadence: "unspecified",
      displayAmount: null,
      comparableLabel: null,
    };
  }

  const amountRegex = /(?:₹|Rs\.?)\s*([\d,]+(?:\.\d+)?)\s*(crores?|cr\.?|lakhs?|l(?![a-z]))?/gi;
  const candidates = [];

  let match;
  while ((match = amountRegex.exec(text)) !== null) {
    const rawNum = Number(String(match[1]).replace(/,/g, ""));
    if (!Number.isFinite(rawNum) || rawNum <= 0) continue;

    const unit = (match[2] || "").toLowerCase();
    let multiplier = 1;
    if (unit.startsWith("crore") || unit.startsWith("cr")) {
      multiplier = 10_000_000;
    } else if (unit.startsWith("lakh") || unit === "l") {
      multiplier = 100_000;
    }

    const amount = rawNum * multiplier;
    const startIdx = Math.max(0, match.index - 45);
    const endIdx = Math.min(text.length, match.index + match[0].length + 35);
    const localContext = text.slice(startIdx, endIdx).toLowerCase();
    const afterContext = text
      .slice(match.index + match[0].length, Math.min(text.length, match.index + match[0].length + 24))
      .toLowerCase();

    let cadence = "unspecified";
    if (/^\s*(?:\/-?\s*)?(?:\/\s*month|\bper\s+month\b|\bp\.m\.|\bmonth\b)/i.test(afterContext)) {
      cadence = "monthly";
    } else if (/^\s*(?:\/-?\s*)?(?:\/\s*(?:year|annum|fy)|\bper\s+(?:year|annum)\b|\bannum\b|\bannual)/i.test(afterContext)) {
      cadence = "annual";
    } else if (/^\s*(?:\/-?\s*)?(?:\bone[\s-]time\b|\blump[\s-]sum\b)/i.test(afterContext) || /\bone[\s-]time\b|\blump[\s-]sum\b/i.test(localContext)) {
      cadence = "one_time";
    }

    const hasDirectGrantKeywords =
      /\b(subsidy|grant|scholarship|fellowship|stipend|pension|allowance|incentive|funeral aid|ex-gratia|reimbursement|financial assistance|dbt|cash assistance)\b/i.test(
        localContext
      );
    const isPureLoanOrCredit =
      /\b(term loan|education loan|mudra loan|working capital loan|collateral-free loan|revolving.*credit|credit card|concessional credit)\b/i.test(
        localContext
      ) && !/\b(loan subsidy|interest subsidy|margin money subsidy|capital subsidy)\b/i.test(localContext);
    const isInsuranceCover =
      /\b(health cover|insurance cover|accidental insurance|medical cover|hospitalization.*cover|cashless.*coverage)\b/i.test(
        localContext
      ) && !hasDirectGrantKeywords;

    let modality = "direct_monetary";
    let comparableGroup = "direct_unspecified";
    let comparableLabel = "Direct financial assistance";

    if (isPureLoanOrCredit) {
      modality = "credit_or_loan";
      comparableGroup = "credit_or_loan";
      comparableLabel = "Loan / credit facility";
    } else if (isInsuranceCover) {
      modality = "insurance_cover";
      comparableGroup = "insurance_cover";
      comparableLabel = "Health / insurance coverage";
    } else if (cadence === "monthly" || (/\bpension\b/i.test(localContext) && cadence === "unspecified")) {
      cadence = "monthly";
      comparableGroup = "direct_monthly";
      comparableLabel = "Monthly recurring support";
    } else if (cadence === "annual") {
      comparableGroup = "direct_annual";
      comparableLabel = "Annual support";
    } else if (cadence === "one_time") {
      comparableGroup = "direct_one_time";
      comparableLabel = "One-time financial assistance";
    }

    candidates.push({
      modality,
      comparableGroup,
      amount,
      cadence,
      displayAmount: `₹${amount.toLocaleString("en-IN")}`,
      comparableLabel,
    });
  }

  if (candidates.length === 0) {
    return {
      modality: "non_comparable",
      comparableGroup: "non_comparable",
      amount: null,
      cadence: "unspecified",
      displayAmount: null,
      comparableLabel: null,
    };
  }

  // Prefer direct monetary clauses over secondary loan/insurance clauses when
  // a scheme lists both; within direct monetary, prefer explicit recurring/one-time
  // benefit clauses before unspecified ancillary caps, then highest amount.
  const directCandidates = candidates.filter(
    (c) => c.modality === "direct_monetary"
  );
  const pool = directCandidates.length > 0 ? directCandidates : candidates;

  const explicitCadencePool = pool.filter((c) => c.cadence !== "unspecified");
  const selectionPool = explicitCadencePool.length > 0 ? explicitCadencePool : pool;

  selectionPool.sort((a, b) => b.amount - a.amount);
  return selectionPool[0];
}

/**
 * Evaluates application status and deadlines strictly from real fields.
 * Unknown status is NEVER treated as open; missing endDate is NEVER treated
 * as an approaching deadline.
 */
export function evaluateAvailability(scheme, nowInput = new Date()) {
  const now = nowInput instanceof Date ? nowInput : new Date(nowInput);
  const nowMs = Number.isNaN(now.getTime()) ? Date.now() : now.getTime();

  const app = scheme?.application || {};
  const rawStatus = typeof app.status === "string" ? app.status.trim() : "";
  const statusKnown =
    rawStatus === "Active" || rawStatus === "Upcoming" || rawStatus === "Closed";

  const startMs = app.startDate ? new Date(app.startDate).getTime() : NaN;
  const endMs = app.endDate ? new Date(app.endDate).getTime() : NaN;

  const hasValidStart = Number.isFinite(startMs);
  const hasKnownDeadline = Number.isFinite(endMs);

  const isExpired = hasKnownDeadline && endMs < nowMs;
  const isNotYetStarted = hasValidStart && startMs > nowMs;

  const isConfirmedOpen =
    rawStatus === "Active" && !isExpired && !isNotYetStarted;

  const daysUntilDeadline =
    hasKnownDeadline && !isExpired
      ? Math.max(0, Math.ceil((endMs - nowMs) / 86_400_000))
      : null;

  const procText =
    typeof app.processingTime === "string" ? app.processingTime : "";
  const hasSeasonalWindow =
    /invited\s+in\s+[a-z]+\s+every\s+year|annual\s+window|seasonal/i.test(
      procText
    );

  const isAnytimeOpen =
    isConfirmedOpen && !hasKnownDeadline && !hasSeasonalWindow;

  return {
    status: statusKnown ? rawStatus : "Unknown",
    statusKnown,
    isConfirmedOpen,
    isExpired,
    isNotYetStarted,
    hasKnownDeadline,
    endDate: hasKnownDeadline ? new Date(endMs).toISOString() : null,
    daysUntilDeadline,
    isAnytimeOpen,
  };
}

/**
 * Evaluates application simplicity strictly from listed required documents
 * and parseable processing time. If neither exists, returns `hasSufficientData: false`
 * with score 0 instead of fabricating an ease score.
 */
export function evaluateSimplicity(scheme) {
  const docs = Array.isArray(scheme?.requiredDocuments)
    ? scheme.requiredDocuments.filter(
        (d) => typeof d === "string" && d.trim().length > 0
      )
    : [];
  const hasDocCount = docs.length > 0;
  const docCount = hasDocCount ? docs.length : null;

  const procRaw =
    typeof scheme?.application?.processingTime === "string"
      ? scheme.application.processingTime.trim()
      : "";

  let processingDays = null;
  if (procRaw) {
    const dayRange = procRaw.match(/(\d+)\s*(?:–|-|to)?\s*(\d+)?\s*(?:working\s*)?days?/i);
    const weekRange = procRaw.match(/(\d+)\s*(?:–|-|to)?\s*(\d+)?\s*weeks?/i);
    const monthRange = procRaw.match(/(\d+)\s*(?:–|-|to)?\s*(\d+)?\s*months?/i);

    if (dayRange) {
      processingDays = Number(dayRange[2] || dayRange[1]);
    } else if (weekRange) {
      processingDays = Number(weekRange[2] || weekRange[1]) * 7;
    } else if (monthRange) {
      processingDays = Number(monthRange[2] || monthRange[1]) * 30;
    }
  }

  if (!hasDocCount && processingDays === null) {
    return {
      hasSufficientData: false,
      docCount: null,
      processingDays: null,
      processingTimeLabel: procRaw || null,
      score: 0,
    };
  }

  let docScore = 0;
  if (hasDocCount) {
    docScore = Math.max(0.05, 1 - Math.min(docCount - 1, 14) / 14);
  }

  let timeScore = 0;
  if (processingDays !== null) {
    timeScore = Math.max(0.05, 1 - Math.min(processingDays, 90) / 90);
  }

  let score = 0;
  if (hasDocCount && processingDays !== null) {
    score = 0.7 * docScore + 0.3 * timeScore;
  } else if (hasDocCount) {
    score = 0.85 * docScore;
  } else {
    score = 0.75 * timeScore;
  }

  return {
    hasSufficientData: true,
    docCount,
    processingDays,
    processingTimeLabel: procRaw || null,
    score: Number(score.toFixed(6)),
  };
}

/**
 * Evaluates whether a scheme is explicitly applicable to the user's saved state.
 * Central (all-India) schemes with empty `applicableStates` are NOT penalized out
 * of eligibility — they simply score 0 for the state-specific preference boost.
 */
export function evaluateStateRelevance(scheme, userProfile) {
  const userState = normalizeText(userProfile?.state);
  const rawStates = Array.isArray(scheme?.applicableStates)
    ? scheme.applicableStates
    : Array.isArray(scheme?.eligibility?.states)
      ? scheme.eligibility.states
      : [];

  const applicableStates = rawStates
    .map((s) => (typeof s === "string" ? s.trim() : ""))
    .filter(Boolean);

  if (applicableStates.length === 0) {
    return {
      scope: "central",
      applicableStates: [],
      matchedUserState: false,
      score: 0,
    };
  }

  const matchedUserState =
    Boolean(userState) &&
    applicableStates.some((st) => normalizeText(st) === userState);

  return {
    scope: "state",
    applicableStates,
    matchedUserState,
    score: matchedUserState ? 1 : 0,
  };
}

/**
 * Computes strictly decreasing normalized weights for ordered priorities.
 * Priority 1 carries the highest weight and dominates lower priorities.
 */
export function computePriorityWeights(count) {
  if (count <= 0) return [];
  const raw = [];
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    const w = Math.pow(1.8, count - 1 - i);
    raw.push(w);
    total += w;
  }
  return raw.map((w) => w / total);
}

function formatDeadlineDate(isoString) {
  if (!isoString) return "";
  try {
    return new Date(isoString).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

/**
 * Scores a single priority criterion for a scheme and returns both a [0, 1]
 * normalized score and an optional factual explanation string.
 */
function scoreCriterion({
  criterion,
  rankNumber,
  scheme,
  userProfile,
  benefitMeta,
  benefitGroupStats,
  availability,
  simplicity,
  stateRel,
}) {
  if (criterion.type === "category") {
    const schemeCats = getSchemeCategories(scheme);
    const matched = schemeCats.some(
      (c) => normalizeText(c) === normalizeText(criterion.category)
    );
    if (!matched) return { score: 0, matched: false, reason: null };
    return {
      score: 1,
      matched: true,
      reason: `Matches your #${rankNumber} priority (${criterion.label} category).`,
    };
  }

  switch (criterion.key) {
    case "financial_benefits": {
      if (benefitMeta.modality === "non_comparable" || !benefitMeta.amount) {
        return { score: 0, matched: false, reason: null };
      }

      const group = benefitMeta.comparableGroup;
      const stats = benefitGroupStats.get(group);
      const logVal = Math.log10(1 + benefitMeta.amount);
      const span = stats ? stats.maxLog - stats.minLog : 0;

      if (benefitMeta.modality === "direct_monetary") {
        // Compare strictly within the same cadence group (monthly vs monthly,
        // annual vs annual, one-time vs one-time) — never rank ₹50,000/year
        // ahead of ₹5,000/month by raw number.
        const score =
          span > 0 ? 0.25 + 0.75 * ((logVal - stats.minLog) / span) : 0.65;
        const cadenceSuffix =
          benefitMeta.cadence === "monthly"
            ? "/month"
            : benefitMeta.cadence === "annual"
              ? "/year"
              : "";
        return {
          score,
          matched: true,
          reason: `Matches your #${rankNumber} financial priority (${benefitMeta.comparableLabel}: ${benefitMeta.displayAmount}${cadenceSuffix}; compared only within the same benefit type).`,
        };
      }

      const score =
        span > 0 ? 0.05 + 0.2 * ((logVal - stats.minLog) / span) : 0.15;
      return {
        score,
        matched: true,
        reason: `Includes quantifiable ${benefitMeta.comparableLabel.toLowerCase()} (${benefitMeta.displayAmount}) for your #${rankNumber} financial priority (not equated to direct cash grants).`,
      };
    }

    case "currently_open": {
      if (!availability.isConfirmedOpen) {
        return { score: 0, matched: false, reason: null };
      }
      return {
        score: 1,
        matched: true,
        reason: `Matches your #${rankNumber} priority: confirmed Active application status.`,
      };
    }

    case "approaching_deadlines": {
      if (
        !availability.isConfirmedOpen ||
        !availability.hasKnownDeadline ||
        availability.daysUntilDeadline === null
      ) {
        return { score: 0, matched: false, reason: null };
      }

      const days = availability.daysUntilDeadline;
      let score = 0.2;
      if (days <= 30) score = 1.0;
      else if (days <= 90) score = 0.8;
      else if (days <= 180) score = 0.6;
      else if (days <= 365) score = 0.4;

      const formatted = formatDeadlineDate(availability.endDate);
      return {
        score,
        matched: true,
        reason: `Matches your #${rankNumber} priority: listed closing date on ${formatted} (${days} day${days === 1 ? "" : "s"} remaining).`,
      };
    }

    case "available_anytime": {
      if (!availability.isAnytimeOpen) {
        return { score: 0, matched: false, reason: null };
      }
      return {
        score: 1,
        matched: true,
        reason: `Matches your #${rankNumber} priority: active with no fixed closing deadline.`,
      };
    }

    case "easy_application": {
      if (!simplicity.hasSufficientData || simplicity.score <= 0) {
        return { score: 0, matched: false, reason: null };
      }
      const parts = [];
      if (simplicity.docCount !== null) {
        parts.push(`${simplicity.docCount} listed document${simplicity.docCount === 1 ? "" : "s"}`);
      }
      if (simplicity.processingTimeLabel) {
        parts.push(`listed processing time: ${simplicity.processingTimeLabel}`);
      }
      return {
        score: simplicity.score,
        matched: true,
        reason: `Prioritized for #${rankNumber} easy application (${parts.join("; ")}).`,
      };
    }

    case "state_specific": {
      if (!stateRel.matchedUserState) {
        return { score: 0, matched: false, reason: null };
      }
      return {
        score: 1,
        matched: true,
        reason: `Matches your #${rankNumber} priority: specifically applicable in ${userProfile.state}.`,
      };
    }

    default:
      return { score: 0, matched: false, reason: null };
  }
}

/**
 * Ranks eligible schemes deterministically according to ordered user priorities.
 *
 * @param {Object} params
 * @param {Array} params.schemes - Eligible schemes returned by Eligibility Engine.
 * @param {Object} [params.userProfile] - Authenticated user profile (e.g. `{ state }`).
 * @param {Array} [params.priorities] - Ordered preference items (index 0 = Priority #1).
 * @param {number|"all"} [params.topN=5] - Number of top recommendations to return.
 * @param {Date} [params.now] - Reference timestamp for deterministic deadline evaluation.
 */
export function rankEligibleSchemes({
  schemes = [],
  userProfile = {},
  priorities = [],
  topN = DEFAULT_TOP_N,
  now = new Date(),
} = {}) {
  const cleanSchemes = filterAndDeduplicateEligibleSchemes(schemes);
  const totalEligible = cleanSchemes.length;
  const normalizedPriorities = normalizePriorities(priorities);
  const hasPreferences = normalizedPriorities.length > 0;

  if (totalEligible === 0) {
    return {
      hasPreferences,
      priorities: normalizedPriorities,
      totalEligible: 0,
      requestedCount: topN,
      returnedCount: 0,
      recommendations: [],
      allRanked: [],
      hasMixedFinancialTypes: false,
      missingUserState:
        normalizedPriorities.some((p) => p.key === "state_specific") &&
        !normalizeText(userProfile?.state),
    };
  }

  // Precompute metadata across eligible pool once for O(n) scaling.
  const precomputed = cleanSchemes.map((scheme, index) => ({
    scheme,
    schemeId: getSchemeId(scheme, index),
    benefitMeta: parseBenefitMetadata(scheme.estimatedBenefit),
    availability: evaluateAvailability(scheme, now),
    simplicity: evaluateSimplicity(scheme),
    stateRel: evaluateStateRelevance(scheme, userProfile),
  }));

  // Compute min/max log stats strictly per comparable benefit group.
  const benefitGroupStats = new Map();
  for (const item of precomputed) {
    if (!item.benefitMeta.amount || item.benefitMeta.comparableGroup === "non_comparable") {
      continue;
    }
    const group = item.benefitMeta.comparableGroup;
    const logVal = Math.log10(1 + item.benefitMeta.amount);
    const existing = benefitGroupStats.get(group);
    if (!existing) {
      benefitGroupStats.set(group, { minLog: logVal, maxLog: logVal, count: 1 });
    } else {
      if (logVal < existing.minLog) existing.minLog = logVal;
      if (logVal > existing.maxLog) existing.maxLog = logVal;
      existing.count += 1;
    }
  }

  const hasMixedFinancialTypes =
    normalizedPriorities.some((p) => p.key === "financial_benefits") &&
    benefitGroupStats.size > 1;

  const weights = computePriorityWeights(normalizedPriorities.length);

  const scored = precomputed.map((entry) => {
    const { scheme, schemeId, benefitMeta, availability, simplicity, stateRel } =
      entry;

    if (!hasPreferences) {
      const defaultReasons = [];
      if (stateRel.matchedUserState && userProfile?.state) {
        defaultReasons.push(`Applicable specifically in ${userProfile.state}.`);
      } else if (stateRel.scope === "central") {
        defaultReasons.push("Available across all Indian states.");
      }
      if (availability.isConfirmedOpen) {
        defaultReasons.push("Confirmed Active application status.");
      }

      return {
        ...scheme,
        schemeId,
        recommendationMeta: {
          score: 0,
          matchedPriorityCount: 0,
          bestMatchedPriorityRank: Number.POSITIVE_INFINITY,
          recommendationReasons: defaultReasons,
          availability,
          benefitMeta,
          simplicity,
          stateRel,
        },
      };
    }

    let totalScore = 0;
    let matchedPriorityCount = 0;
    let bestMatchedPriorityRank = Number.POSITIVE_INFINITY;
    const recommendationReasons = [];

    normalizedPriorities.forEach((criterion, idx) => {
      const evaluation = scoreCriterion({
        criterion,
        rankNumber: idx + 1,
        scheme,
        userProfile,
        benefitMeta,
        benefitGroupStats,
        availability,
        simplicity,
        stateRel,
      });

      if (evaluation.score > 0) {
        totalScore += evaluation.score * weights[idx];
      }
      if (evaluation.matched) {
        matchedPriorityCount += 1;
        if (idx < bestMatchedPriorityRank) {
          bestMatchedPriorityRank = idx;
        }
        if (evaluation.reason) {
          recommendationReasons.push(evaluation.reason);
        }
      }
    });

    if (recommendationReasons.length === 0) {
      recommendationReasons.push(
        "Eligible for your profile; included as a fallback match when selected priorities had no matching metadata."
      );
    }

    return {
      ...scheme,
      schemeId,
      recommendationMeta: {
        score: Number(totalScore.toFixed(6)),
        matchedPriorityCount,
        bestMatchedPriorityRank,
        recommendationReasons,
        availability,
        benefitMeta,
        simplicity,
        stateRel,
      },
    };
  });

  // Deterministic multi-key sorting & tie-breaking.
  scored.sort((a, b) => {
    const ma = a.recommendationMeta;
    const mb = b.recommendationMeta;

    if (hasPreferences) {
      if (mb.score !== ma.score) {
        return mb.score - ma.score;
      }
      if (mb.matchedPriorityCount !== ma.matchedPriorityCount) {
        return mb.matchedPriorityCount - ma.matchedPriorityCount;
      }
      if (ma.bestMatchedPriorityRank !== mb.bestMatchedPriorityRank) {
        return ma.bestMatchedPriorityRank - mb.bestMatchedPriorityRank;
      }
    } else {
      // Sensible deterministic default when no priorities selected:
      // State-specific match -> confirmed active -> alphabetical name
      if (mb.stateRel.matchedUserState !== ma.stateRel.matchedUserState) {
        return mb.stateRel.matchedUserState ? 1 : -1;
      }
    }

    if (mb.availability.isConfirmedOpen !== ma.availability.isConfirmedOpen) {
      return mb.availability.isConfirmedOpen ? 1 : -1;
    }

    const nameCompare = String(a.name || "").localeCompare(
      String(b.name || ""),
      "en",
      { sensitivity: "base" }
    );
    if (nameCompare !== 0) return nameCompare;

    return String(a.schemeId).localeCompare(String(b.schemeId));
  });

  const ranked = scored.map((item, idx) => ({
    ...item,
    recommendationMeta: {
      ...item.recommendationMeta,
      rank: idx + 1,
    },
  }));

  const limit =
    topN === "all"
      ? totalEligible
      : Math.max(1, Math.min(totalEligible, Number(topN) || DEFAULT_TOP_N));

  const recommendations = ranked.slice(0, limit);

  return {
    hasPreferences,
    priorities: normalizedPriorities,
    totalEligible,
    requestedCount: topN,
    returnedCount: recommendations.length,
    recommendations,
    allRanked: ranked,
    hasMixedFinancialTypes,
    missingUserState:
      normalizedPriorities.some((p) => p.key === "state_specific") &&
      !normalizeText(userProfile?.state),
  };
}
