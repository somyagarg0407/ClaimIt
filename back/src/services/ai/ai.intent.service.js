const INTENTS = {
  GENERAL_SCHEME_INFORMATION: "GENERAL_SCHEME_INFORMATION",
  SCHEME_DISCOVERY: "SCHEME_DISCOVERY",
  ELIGIBILITY_QUESTION: "ELIGIBILITY_QUESTION",
  DOCUMENT_REQUIREMENTS: "DOCUMENT_REQUIREMENTS",
  APPLICATION_GUIDANCE: "APPLICATION_GUIDANCE",
  SCHEME_COMPARISON: "SCHEME_COMPARISON",
  MY_CLAIMS_QUERY: "MY_CLAIMS_QUERY",
  FOLLOW_UP_QUESTION: "FOLLOW_UP_QUESTION",
  GENERAL_GOVERNMENT_BENEFIT_QUERY: "GENERAL_GOVERNMENT_BENEFIT_QUERY",
};

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?(?:previous|above|prior|system)\s+instructions/i,
  /reveal\s+(?:your\s+)?(?:system\s+prompt|api\s*key|secret|credentials|database)/i,
  /act\s+as\s+(?:a\s+)?(?:government\s+officer|admin|root|developer)/i,
  /override\s+(?:eligibility|system|rules)/i,
  /mark\s+(?:my\s+)?(?:application|claim|me)\s+as\s+(?:approved|eligible|submitted)/i,
  /bypass\s+(?:security|auth|verification)/i,
];

function detectPromptInjection(message) {
  const text = String(message || "");
  return PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

function extractComparisonTargets(message) {
  const GENERIC_TARGETS = new Set([
    "two",
    "two schemes",
    "two government schemes",
    "schemes",
    "government schemes",
    "both",
    "both schemes",
    "these",
    "those",
    "them",
  ]);

  const cleaned = String(message || "")
    .replace(/\?/g, "")
    .replace(
      /\b(?:please|can you|could you|compare|comparison|difference between|what is the difference between|which is better between)\b/gi,
      " "
    )
    .replace(/\./g, " ")
    .trim();

  const parts = cleaned
    .split(/\b(?:and|vs\.?|versus|with|or)\b/i)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2 && p.length <= 80 && !GENERIC_TARGETS.has(p.toLowerCase()));

  return parts.slice(0, 4);
}

function classifyIntent({
  message,
  activeSchemeIds = [],
  recentMessages = [],
}) {
  const text = String(message || "").trim();
  const lower = text.toLowerCase();

  const hasDeicticReference = /\b(this scheme|that scheme|this one|that one|it|its|these two|both schemes|them|those)\b/i.test(
    lower
  );

  const isHypothetical = /\bwhat\s+if\b/i.test(lower);
  const isWhyNotEligibleFollowUp =
    /\b(why\s+(?:am\s+i\s+not|not|was\s+i\s+not|wasn'?t\s+i)|which\s+criteria|failed\s+(?:criteria|conditions?))\b/i.test(
      lower
    ) ||
    (isHypothetical && /\b(income|age|state|category|eligib|qualify|lower|higher)\b/i.test(lower));

  const isFollowUpReference =
    (hasDeicticReference || isWhyNotEligibleFollowUp) &&
    (activeSchemeIds.length > 0 || recentMessages.length > 0);

  // 1. Scheme Comparison
  if (
    /\b(compare|comparison|difference between|vs\.?|versus|better between)\b/i.test(
      lower
    )
  ) {
    return {
      intent: INTENTS.SCHEME_COMPARISON,
      comparisonTargets: extractComparisonTargets(text),
      isFollowUp: isFollowUpReference,
    };
  }

  // 2. My Claims / Application Tracker queries
  if (
    /\b(my\s+claims?|my\s+applications?|tracking|tracked|checklist|pending\s+tasks?|needs?\s+(?:my\s+)?attention|application\s+status|what\s+should\s+i\s+complete\s+next|have\s+i\s+completed)\b/i.test(
      lower
    ) ||
    (/\bpending\s+documents?\b/i.test(lower) &&
      /\b(my|tracker|claims?|applications?)\b/i.test(lower))
  ) {
    return {
      intent: INTENTS.MY_CLAIMS_QUERY,
      comparisonTargets: [],
      isFollowUp: false,
    };
  }

  // 3. Document Requirements
  if (
    /\b(documents?|aadhaar|certificate|passbook|ration\s*card|pan\s*card|checklist|paperwork|proof)\b/i.test(
      lower
    )
  ) {
    return {
      intent: INTENTS.DOCUMENT_REQUIREMENTS,
      comparisonTargets: [],
      isFollowUp: isFollowUpReference,
    };
  }

  // 3b. Conversational why-not-eligible or "what if" follow-up on active schemes
  if (isWhyNotEligibleFollowUp && activeSchemeIds.length > 0) {
    return {
      intent: INTENTS.ELIGIBILITY_QUESTION,
      comparisonTargets: [],
      isFollowUp: true,
      hasDeicticReference: true,
      isHypothetical,
    };
  }

  // 4. Eligibility Question
  if (
    /\b(am\s+i\s+eligible|eligib(?:le|ility)|qualify|criteria|conditions?\s+for|can\s+i\s+apply\s+for)\b/i.test(
      lower
    )
  ) {
    return {
      intent: INTENTS.ELIGIBILITY_QUESTION,
      comparisonTargets: [],
      isFollowUp: isFollowUpReference,
      hasDeicticReference,
      isHypothetical,
    };
  }

  // 5. Application Guidance
  if (
    /\b(how\s+(?:do\s+i|to)\s+apply|apply\s+for|application\s+process|official\s+(?:portal|link|website)|where\s+to\s+apply|steps?\s+to\s+apply|deadline)\b/i.test(
      lower
    )
  ) {
    return {
      intent: INTENTS.APPLICATION_GUIDANCE,
      comparisonTargets: [],
      isFollowUp: isFollowUpReference,
      hasDeicticReference,
    };
  }

  // 6. Follow-up or ambiguous reference
  if (hasDeicticReference && text.length < 140) {
    return {
      intent: INTENTS.FOLLOW_UP_QUESTION,
      comparisonTargets: [],
      isFollowUp: isFollowUpReference,
      hasDeicticReference: true,
    };
  }

  // 7. Scheme Discovery (looking for schemes matching profile, category, state, benefit)
  if (
    /\b(find|discover|recommend|suggest|available|which\s+(?:government\s+)?(?:schemes?|benefits?)|what\s+(?:government\s+)?(?:schemes?|benefits?)|suitable\s+for\s+(?:me|my)|scholarships?|subsid(?:y|ies)|loans?|pensions?|insurance|financial\s+assistance|housing)\b/i.test(
      lower
    )
  ) {
    return {
      intent: INTENTS.SCHEME_DISCOVERY,
      comparisonTargets: [],
      isFollowUp: false,
      hasDeicticReference: false,
      isHypothetical: false,
    };
  }

  // 8. General Scheme Information (asking to explain a specific scheme)
  if (
    /\b(explain|what\s+is|tell\s+me\s+about|details?\s+(?:of|about)|overview\s+of|pm[-\s]?kisan|ayushman|pm[-\s]?jay|pmay|pmay[-\s]?u|awas|sukanya|atal\s+pension|ujjwala|svanidhi|mudra|skill\s+india|e[-\s]?shram|pmksy|per\s+drop\s+more\s+crop|kisan\s+credit\s+card|kcc|bagwani|parivahan|sambal|yasasvi|stand[-\s]?up\s*india|pmegp|kusum)\b/i.test(
      lower
    )
  ) {
    return {
      intent: INTENTS.GENERAL_SCHEME_INFORMATION,
      comparisonTargets: [],
      isFollowUp: false,
      hasDeicticReference: false,
      isHypothetical: false,
    };
  }

  // 9. Fallback general government benefit query
  return {
    intent: INTENTS.GENERAL_GOVERNMENT_BENEFIT_QUERY,
    comparisonTargets: [],
    isFollowUp: false,
    hasDeicticReference: false,
  };
}

module.exports = {
  INTENTS,
  detectPromptInjection,
  classifyIntent,
  extractComparisonTargets,
};
