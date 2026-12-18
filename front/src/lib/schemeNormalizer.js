/**
 * Frontend normalization layer for ClaimIt scheme records.
 *
 * Older baseline schemes and newly researched/seeded schemes store rich
 * details in slightly different shapes (for example, `fullDescription` in
 * newly seeded schemes embeds "Key conditions:", "Exclusions:", and
 * "How to apply (...):" inside a single string, while `requiredDocuments`
 * may be empty when official checklists are unverified).
 *
 * This module parses and normalizes those fields strictly from existing
 * record data—never inventing official criteria, benefits, or documents.
 */

const SECTION_MARKER_REGEX =
  /\b(Key conditions|Exclusions|How to apply(?:\s*\([^)]+\))?)\s*:/gi;

function cleanText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function formatInr(amount) {
  if (amount === undefined || amount === null || Number.isNaN(Number(amount))) {
    return null;
  }
  return `₹${Number(amount).toLocaleString("en-IN")}`;
}

function formatSchemeDate(isoDate) {
  if (!isoDate) return null;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Splits a raw fullDescription string into structured sections if markers
 * like "Key conditions:", "Exclusions:", or "How to apply (online):" exist.
 */
function parseFullDescription(fullDescription) {
  const raw = cleanText(fullDescription);
  if (!raw) {
    return {
      introParagraphs: [],
      introHighlights: [],
      parsedConditions: [],
      parsedExclusions: [],
      applyMode: null,
      parsedApplyText: "",
    };
  }

  const matches = [...raw.matchAll(SECTION_MARKER_REGEX)];
  const sections = {
    intro: raw,
    conditions: "",
    exclusions: "",
    apply: "",
    applyMode: null,
  };

  if (matches.length > 0) {
    sections.intro = raw.slice(0, matches[0].index).trim();

    for (let i = 0; i < matches.length; i += 1) {
      const match = matches[i];
      const label = match[1].toLowerCase();
      const start = match.index + match[0].length;
      const end = i + 1 < matches.length ? matches[i + 1].index : raw.length;
      const body = raw.slice(start, end).trim().replace(/^[.:;\s]+/, "");

      if (label.startsWith("key conditions")) {
        sections.conditions = body;
      } else if (label.startsWith("exclusions")) {
        sections.exclusions = body;
      } else if (label.startsWith("how to apply")) {
        sections.apply = body;
        const modeMatch = match[1].match(/\(([^)]+)\)/);
        if (modeMatch) {
          sections.applyMode = normalizeApplyMode(modeMatch[1]);
        }
      }
    }
  }

  const introSentences = splitIntoSentences(sections.intro);
  let introParagraphs = [];
  let introHighlights = [];

  if (introSentences.length <= 2) {
    if (sections.intro) introParagraphs = [sections.intro];
  } else {
    introParagraphs = [introSentences.slice(0, 2).join(" ")];
    introHighlights = introSentences.slice(2);
  }

  return {
    introParagraphs,
    introHighlights,
    parsedConditions: splitSemicolonClauses(sections.conditions),
    parsedExclusions: splitSemicolonClauses(sections.exclusions),
    applyMode: sections.applyMode,
    parsedApplyText: sections.apply,
  };
}

function splitIntoSentences(text) {
  const cleaned = cleanText(text);
  if (!cleaned) return [];
  // Split on sentence boundaries without breaking decimal numbers or URLs.
  return cleaned
    .split(/(?<=[.!?])\s+(?=[A-Z0-9₹])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitSemicolonClauses(text) {
  const cleaned = cleanText(text);
  if (!cleaned) return [];
  return cleaned
    .replace(/\.$/, "")
    .split(/\s*;\s*/)
    .map((item) => cleanText(item).replace(/\.$/, ""))
    .filter(Boolean);
}

function normalizeApplyMode(rawMode) {
  const lower = String(rawMode || "").toLowerCase();
  const hasOnline = lower.includes("online");
  const hasOffline = lower.includes("offline");
  if (hasOnline && hasOffline) return "Online & Offline";
  if (hasOnline) return "Online";
  if (hasOffline) return "Offline";
  return null;
}

/**
 * Classifies a single benefit string into an accessible category tag
 * strictly from the text itself.
 */
function inferBenefitType(text) {
  const lower = String(text || "").toLowerCase();
  if (/insurance|ex-gratia|hospital|health cover|medical|accidental death/.test(lower)) {
    return "Insurance & Protection";
  }
  if (/loan|credit|mudra|working capital/.test(lower)) {
    return "Loan / Credit";
  }
  if (/subsidy|interest subsidy|grant|blc|ahp|arh|iss/.test(lower)) {
    return "Subsidy & Grant";
  }
  if (/pension|retirement|savings|maturity/.test(lower)) {
    return "Pension & Savings";
  }
  if (/scholarship|tuition|fellowship/.test(lower)) {
    return "Scholarship & Aid";
  }
  if (/training|placement|skill|counselling/.test(lower)) {
    return "Training & Employment";
  }
  return "Direct Benefit";
}

/**
 * Builds structured Key Benefit cards from `estimatedBenefit` and
 * `eligibility.incomeTiers` (when present).
 */
function extractKeyBenefits(scheme) {
  const benefits = [];
  const rawBenefit = cleanText(scheme?.estimatedBenefit);

  if (rawBenefit) {
    const parts = rawBenefit
      .split(/\s*;\s*/)
      .map((p) => cleanText(p).replace(/^plus\s+/i, ""))
      .filter(Boolean);

    parts.forEach((part, index) => {
      const colonIdx = part.indexOf(":");
      if (colonIdx > 0 && colonIdx < 45) {
        const heading = part.slice(0, colonIdx).trim();
        const detail = part.slice(colonIdx + 1).trim();
        benefits.push({
          id: `benefit-${index}`,
          type: inferBenefitType(part),
          title: heading,
          detail,
        });
      } else {
        benefits.push({
          id: `benefit-${index}`,
          type: inferBenefitType(part),
          title: parts.length === 1 ? "Primary Benefit" : `Benefit Component ${index + 1}`,
          detail: part,
        });
      }
    });
  }

  const incomeTiers = Array.isArray(scheme?.eligibility?.incomeTiers)
    ? scheme.eligibility.incomeTiers
    : [];

  const tierBenefits = incomeTiers
    .filter((t) => t && (t.label || t.benefit || t.description))
    .map((tier, idx) => ({
      id: `tier-${idx}`,
      label: tier.label || `Tier ${idx + 1}`,
      incomeRange:
        tier.description ||
        (tier.maxAnnualIncome
          ? `Up to ${formatInr(tier.maxAnnualIncome)}/year`
          : null),
      benefit: tier.benefit || "",
    }));

  return { benefits, tierBenefits };
}

function dedupeStrings(items) {
  const seen = new Set();
  const result = [];
  for (const raw of items) {
    const cleaned = cleanText(raw);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase().replace(/[.;]+$/, "");
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
  }
  return result;
}

/**
 * Extracts structured, non-empty eligibility criteria strictly from the
 * scheme's `eligibility` subdocument and parsed description conditions.
 */
function extractEligibilityCriteria(scheme, parsed) {
  const e = scheme?.eligibility || {};
  const criteria = [];

  // 1. Age
  if (e.minAge !== undefined && e.minAge !== null && e.maxAge !== undefined && e.maxAge !== null) {
    criteria.push({
      key: "age",
      label: "Age Requirement",
      value: `${e.minAge} to ${e.maxAge} years`,
    });
  } else if (e.minAge !== undefined && e.minAge !== null) {
    criteria.push({
      key: "age",
      label: "Minimum Age",
      value: `${e.minAge} years and above`,
    });
  } else if (e.maxAge !== undefined && e.maxAge !== null) {
    criteria.push({
      key: "age",
      label: "Maximum Age",
      value: `Up to ${e.maxAge} years`,
    });
  }

  // 2. Income limits
  const incomeBasisLabel =
    e.incomeBasis === "household"
      ? " (Household)"
      : e.incomeBasis === "individual"
      ? " (Individual)"
      : "";

  if (
    e.minAnnualIncome !== undefined &&
    e.minAnnualIncome !== null &&
    e.maxAnnualIncome !== undefined &&
    e.maxAnnualIncome !== null
  ) {
    criteria.push({
      key: "income",
      label: `Annual Income${incomeBasisLabel}`,
      value: `${formatInr(e.minAnnualIncome)} to ${formatInr(e.maxAnnualIncome)}`,
    });
  } else if (e.maxAnnualIncome !== undefined && e.maxAnnualIncome !== null) {
    criteria.push({
      key: "income",
      label: `Maximum Annual Income${incomeBasisLabel}`,
      value: `Up to ${formatInr(e.maxAnnualIncome)}`,
    });
  } else if (e.minAnnualIncome !== undefined && e.minAnnualIncome !== null) {
    criteria.push({
      key: "income",
      label: `Minimum Annual Income${incomeBasisLabel}`,
      value: `${formatInr(e.minAnnualIncome)} and above`,
    });
  }

  // 3. Occupations
  if (Array.isArray(e.occupations) && e.occupations.length > 0) {
    criteria.push({
      key: "occupations",
      label: "Occupation / Beneficiary Group",
      value: e.occupations.join(", "),
    });
  }

  // 4. Gender
  if (Array.isArray(e.gender) && e.gender.length > 0) {
    const normalized = e.gender.map((g) => g.toLowerCase());
    const isAll =
      normalized.includes("male") &&
      normalized.includes("female") &&
      (normalized.includes("other") || normalized.length >= 3);

    criteria.push({
      key: "gender",
      label: "Gender",
      value: isAll ? "Open to all genders" : e.gender.join(", "),
    });
  }

  // 5. Social Category
  if (Array.isArray(e.casteCategories) && e.casteCategories.length > 0) {
    criteria.push({
      key: "category",
      label: "Social Category",
      value: e.casteCategories.join(", "),
    });
  }

  // 6. Education
  if (Array.isArray(e.education) && e.education.length > 0) {
    criteria.push({
      key: "education",
      label: "Education Qualification",
      value: e.education.join(", "),
    });
  }

  // 7. State / Region Restrictions
  if (Array.isArray(e.states) && e.states.length > 0) {
    criteria.push({
      key: "states",
      label: "Applicable States / UTs",
      value: e.states.join(", "),
    });
  }
  if (Array.isArray(e.excludedStates) && e.excludedStates.length > 0) {
    criteria.push({
      key: "excludedStates",
      label: "Excluded States / UTs",
      value: e.excludedStates.join(", "),
    });
  }

  // 8. Residence Type (Rural/Urban)
  if (e.ruralUrban) {
    criteria.push({
      key: "ruralUrban",
      label: "Area Applicability",
      value:
        e.ruralUrban === "Both"
          ? "Both Rural and Urban areas"
          : `${e.ruralUrban} areas only`,
    });
  }

  // 9. BPL
  if (e.bplRequired === true) {
    criteria.push({
      key: "bpl",
      label: "BPL Status",
      value: "Below Poverty Line (BPL) household required",
    });
  }

  // 10. Land Ownership
  if (e.landOwnership && (e.landOwnership.required || e.landOwnership.description)) {
    const landParts = [];
    if (e.landOwnership.minAcres !== undefined) {
      landParts.push(`Min ${e.landOwnership.minAcres} acres`);
    }
    if (e.landOwnership.maxAcres !== undefined) {
      landParts.push(`Max ${e.landOwnership.maxAcres} acres`);
    }
    if (e.landOwnership.maxHectares !== undefined) {
      landParts.push(`Up to ${e.landOwnership.maxHectares} hectares`);
    }
    const summary = e.landOwnership.description || landParts.join(" · ") || "Required";
    criteria.push({
      key: "landOwnership",
      label: "Land Ownership",
      value: summary,
    });
  }

  // 11. Disability Criteria
  if (e.disabilityCriteria && (e.disabilityCriteria.required || e.disabilityCriteria.description)) {
    const detail =
      e.disabilityCriteria.description ||
      (e.disabilityCriteria.minPercentage !== undefined
        ? `Minimum ${e.disabilityCriteria.minPercentage}% certified disability`
        : "Certified disability required");
    criteria.push({
      key: "disability",
      label: "Disability Requirement",
      value: detail,
    });
  }

  // 12. Minority Criteria
  if (e.minorityCriteria && (e.minorityCriteria.required || e.minorityCriteria.description)) {
    const communities =
      Array.isArray(e.minorityCriteria.communities) && e.minorityCriteria.communities.length > 0
        ? ` (${e.minorityCriteria.communities.join(", ")})`
        : "";
    criteria.push({
      key: "minority",
      label: "Minority Status",
      value:
        e.minorityCriteria.description ||
        `Notified minority community${communities}`,
    });
  }

  // 13. OR Branches
  const orBranches = Array.isArray(e.orBranches)
    ? e.orBranches.filter((b) => b && b.label)
    : [];

  // 14. Additional conditions (structured + parsed from description, deduplicated)
  const additionalConditions = dedupeStrings([
    ...(Array.isArray(e.additionalConditions) ? e.additionalConditions : []),
    ...(Array.isArray(scheme?.additionalEligibilityConditions)
      ? scheme.additionalEligibilityConditions
      : []),
    ...(parsed?.parsedConditions || []),
  ]).filter((cond) => {
    // Avoid duplicating "TIERED INCOME LIMITS: ..." if we already render structured incomeTiers cards
    if (
      Array.isArray(e.incomeTiers) &&
      e.incomeTiers.length > 0 &&
      /^tiered income limits:/i.test(cond)
    ) {
      return false;
    }
    return true;
  });

  // 15. Exclusions (structured + parsed from description, deduplicated)
  const exclusions = dedupeStrings([
    ...(Array.isArray(e.exclusions) ? e.exclusions : []),
    ...(parsed?.parsedExclusions || []),
  ]);

  // 16. Unverified / manual verification conditions
  const unverifiedConditions = dedupeStrings(
    Array.isArray(e.unverifiedConditions) ? e.unverifiedConditions : []
  );

  return {
    criteria,
    orBranches,
    additionalConditions,
    exclusions,
    unverifiedConditions,
  };
}

/**
 * Normalizes required documents from string arrays or structured objects
 * and classifies conditional items without fabricating any requirements.
 */
function normalizeRequiredDocuments(scheme) {
  const rawDocs = Array.isArray(scheme?.requiredDocuments)
    ? scheme.requiredDocuments
    : [];

  const docs = rawDocs
    .map((entry, idx) => {
      if (!entry) return null;
      if (typeof entry === "string") {
        const name = cleanText(entry);
        if (!name) return null;
        const isConditional =
          /\((?:if applicable|as applicable|optional|if previously issued|for [^)]+)\)/i.test(
            name
          ) || /\b(?:if applicable|as applicable|optional)\b/i.test(name);
        return {
          id: `doc-${idx}`,
          name,
          requirementType: isConditional ? "Conditional" : "Mandatory",
          isConditional,
        };
      }
      if (typeof entry === "object") {
        const name = cleanText(entry.name || entry.title || entry.document);
        if (!name) return null;
        const isConditional = Boolean(
          entry.conditional ||
            entry.isConditional ||
            entry.optional ||
            entry.mandatory === false ||
            /\b(?:if applicable|as applicable|optional)\b/i.test(name)
        );
        return {
          id: `doc-${idx}`,
          name,
          requirementType: isConditional ? "Conditional" : "Mandatory",
          isConditional,
          note: entry.note ? cleanText(entry.note) : null,
        };
      }
      return null;
    })
    .filter(Boolean);

  return {
    documents: docs,
    hasVerifiedDocuments: docs.length > 0,
    unavailableMessage:
      "Official document requirements are not yet verified. Please check the official scheme portal.",
  };
}

/**
 * Builds numbered application steps and channel modes (Online / Offline)
 * strictly from scheme application data, parsed instructions, and links.
 */
function extractHowToApply(scheme, parsed) {
  const rawProcess = cleanText(
    scheme?.application?.applicationProcess || parsed?.parsedApplyText
  );
  const explicitMode = normalizeApplyMode(
    scheme?.application?.applicationMode || parsed?.applyMode
  );

  const steps = [];
  if (rawProcess) {
    const sentences = rawProcess
      .split(/\s*;\s*|(?<=[.!?])\s+(?=[A-Z])/)
      .map((s) => cleanText(s).replace(/\.$/, ""))
      .filter(Boolean);

    for (const sentence of sentences) {
      if (sentence.length > 100) {
        // Break long imperative sequences cleanly into readable steps
        const sub = sentence
          .split(
            /(?:,\s*(?:then|and(?=\s+(?:apply|upload|submit|obtain|confirm|print|track|select|attach|accept|fill|complete))|followed by)\s+|,\s+(?=(?:navigate|collect|attach|submit|confirm|print|track|select|fill|upload|accept)\b))/i
          )
          .map((s) => {
            const trimmed = cleanText(s).replace(/^and\s+/i, "");
            return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
          })
          .filter((s) => s.length > 3);
        steps.push(...sub);
      } else {
        steps.push(sentence);
      }
    }
  }

  let mode = explicitMode;
  if (!mode && rawProcess) {
    const lower = rawProcess.toLowerCase();
    const mentionsOnline = /https?:\/\/|portal|online|website/.test(lower);
    const mentionsOffline = /office|branch|csc|common service|gram panchayat|kendra|offline|in person/.test(
      lower
    );
    if (mentionsOnline && mentionsOffline) mode = "Online & Offline";
    else if (mentionsOnline) mode = "Online";
    else if (mentionsOffline) mode = "Offline";
  }
  if (!mode && scheme?.officialLinks?.applicationPortal) {
    mode = "Online";
  }

  const onlineAvailable =
    mode === "Online" ||
    mode === "Online & Offline" ||
    Boolean(scheme?.officialLinks?.applicationPortal);
  const offlineAvailable =
    mode === "Offline" ||
    mode === "Online & Offline" ||
    /csc|common service|branch|office|panchayat|lok seva|mp online|ulb/i.test(
      rawProcess
    );

  // Fallback generic steps grounded strictly in verified fields if no rawProcess exists
  const finalSteps =
    steps.length > 0
      ? steps
      : [
          "Review the eligibility criteria and gather the required documents listed on this page.",
          scheme?.officialLinks?.applicationPortal
            ? `Open the official application portal (${scheme.officialLinks.applicationPortal}) to start your application.`
            : `Contact ${scheme?.department || "the implementing department"} for the official application form.`,
          "Submit your application through the official channel and save your reference ID in ClaimIt My Claims to track progress.",
        ];

  return {
    mode: mode || "Official Portal",
    onlineAvailable,
    offlineAvailable,
    steps: finalSteps,
    applicationPortal: scheme?.officialLinks?.applicationPortal || null,
    officialWebsite: scheme?.officialLinks?.officialWebsite || null,
  };
}

/**
 * Normalizes a full scheme record for SchemeDetails.jsx.
 */
function normalizeSchemeDetails(scheme) {
  if (!scheme) return null;

  const parsed = parseFullDescription(scheme.description?.fullDescription);
  const { benefits, tierBenefits } = extractKeyBenefits(scheme);
  const eligibilityData = extractEligibilityCriteria(scheme, parsed);
  const documentsData = normalizeRequiredDocuments(scheme);
  const howToApply = extractHowToApply(scheme, parsed);

  const categories = Array.isArray(scheme.category)
    ? scheme.category.filter(Boolean)
    : scheme.category
    ? [scheme.category]
    : [];

  const startDate = formatSchemeDate(scheme.application?.startDate);
  const endDate = formatSchemeDate(scheme.application?.endDate);
  const verifiedDate = formatSchemeDate(
    scheme.sourceVerification?.lastVerifiedDate ||
      scheme.sourceVerification?.verifiedAt
  );

  return {
    raw: scheme,
    id: scheme._id || scheme.slug,
    name: cleanText(scheme.name),
    categories,
    department: cleanText(scheme.department),
    governmentLevel: scheme.governmentLevel ? cleanText(scheme.governmentLevel) : null,
    shortDescription: cleanText(scheme.description?.shortDescription),
    estimatedBenefit: cleanText(scheme.estimatedBenefit),
    overview: {
      paragraphs: parsed.introParagraphs,
      highlights: parsed.introHighlights,
    },
    benefits,
    tierBenefits,
    eligibility: eligibilityData,
    documents: documentsData,
    howToApply,
    applicationInfo: {
      status: scheme.application?.status || "Active",
      processingTime: scheme.application?.processingTime
        ? cleanText(scheme.application.processingTime)
        : null,
      startDate,
      endDate,
      department: cleanText(scheme.department),
      verificationStatus: scheme.sourceVerification?.verificationStatus || null,
      verifiedDate,
      sourceUrl:
        scheme.sourceVerification?.mySchemeUrl ||
        scheme.sourceVerification?.sourceUrl ||
        scheme.sourceVerification?.additionalVerificationUrl ||
        null,
    },
    officialLinks: {
      applicationPortal: scheme.officialLinks?.applicationPortal || null,
      officialWebsite: scheme.officialLinks?.officialWebsite || null,
    },
    tags: Array.isArray(scheme.tags) ? scheme.tags.filter(Boolean) : [],
  };
}

export {
  cleanText,
  formatInr,
  formatSchemeDate,
  parseFullDescription,
  extractKeyBenefits,
  extractEligibilityCriteria,
  normalizeRequiredDocuments,
  extractHowToApply,
  normalizeSchemeDetails,
};
