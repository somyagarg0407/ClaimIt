const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";

// Strict explicit allowlist of approved free-tier Gemini models.
// Arbitrary Flash/Gemma identifiers and all Pro/Ultra/paid models are rejected.
const APPROVED_FREE_TIER_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash-lite",
];

const MODEL_CACHE_TTL_MS = 15 * 60 * 1000;
const QUOTA_COOLDOWN_MS = 5 * 60 * 1000;

let cachedVerifiedModel = null;
let cachedModelsList = [];
let modelCacheExpiresAt = 0;
let quotaExhaustedUntil = 0;
let customTestGenerator = null;

function redactSecrets(text) {
  if (!text) return "";
  return String(text)
    .replace(/([?&]key=)[^&\s"']+/gi, "$1[REDACTED]")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_KEY]");
}

function isAiEnabled() {
  return String(process.env.AI_ENABLED || "true").toLowerCase() !== "false";
}

function getConfiguredProvider() {
  return String(process.env.AI_PROVIDER || "gemini").toLowerCase().trim();
}

function getApiKey() {
  return String(process.env.GEMINI_API_KEY || "").trim();
}

function getConfiguredModel() {
  return String(process.env.GEMINI_MODEL || "").trim();
}

function isFreeTierModelAllowed(modelName) {
  const short = String(modelName || "")
    .replace(/^models\//, "")
    .toLowerCase()
    .trim();
  return APPROVED_FREE_TIER_MODELS.includes(short);
}

function stripJsonCodeFences(rawText) {
  const trimmed = String(rawText || "").trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

async function fetchAvailableModelsForKey(apiKey, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(
      `${GEMINI_API_BASE}/models?key=${encodeURIComponent(apiKey)}`,
      { method: "GET", signal: controller.signal }
    );

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const err = new Error(
        errBody?.error?.message || `ListModels failed with status ${res.status}`
      );
      err.status = res.status;
      throw err;
    }

    const data = await res.json();
    const models = (data.models || [])
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent")
      )
      .map((m) => String(m.name || "").replace(/^models\//, ""))
      .filter(Boolean);

    return models;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveAvailableFreeModel() {
  const apiKey = getApiKey();
  if (!apiKey) {
    return { ok: false, reason: "not_configured" };
  }

  const configuredModel = getConfiguredModel();

  if (
    cachedVerifiedModel &&
    modelCacheExpiresAt > Date.now() &&
    (!configuredModel || cachedVerifiedModel === configuredModel)
  ) {
    return {
      ok: true,
      model: cachedVerifiedModel,
      availableModels: cachedModelsList,
    };
  }

  try {
    const available = await fetchAvailableModelsForKey(apiKey);
    cachedModelsList = available;

    let chosen = null;

    if (configuredModel) {
      if (!isFreeTierModelAllowed(configuredModel)) {
        return {
          ok: false,
          reason: "paid_model_blocked",
          message: `Configured model "${configuredModel}" is not permitted under the free-tier-only policy.`,
        };
      }
      if (available.includes(configuredModel)) {
        chosen = configuredModel;
      } else {
        return {
          ok: false,
          reason: "model_unavailable",
          message: `Configured model "${configuredModel}" is not available for this API key.`,
        };
      }
    } else {
      chosen =
        APPROVED_FREE_TIER_MODELS.find((candidate) =>
          available.includes(candidate)
        ) || null;
    }

    if (!chosen) {
      return {
        ok: false,
        reason: "model_unavailable",
        message: "No approved free-tier Gemini model is available for this API key.",
      };
    }

    cachedVerifiedModel = chosen;
    modelCacheExpiresAt = Date.now() + MODEL_CACHE_TTL_MS;

    return { ok: true, model: chosen, availableModels: available };
  } catch (err) {
    if (err.status === 429) {
      quotaExhaustedUntil = Date.now() + QUOTA_COOLDOWN_MS;
      return {
        ok: false,
        reason: "quota_exhausted",
        message: redactSecrets(err.message),
      };
    }
    return {
      ok: false,
      reason: "ai_unavailable",
      message: redactSecrets(err.message),
    };
  }
}

async function generateJson({
  systemInstruction,
  prompt,
  responseSchema,
  temperature = 0.2,
  maxOutputTokens = 700,
}) {
  if (!isAiEnabled()) {
    return { ok: false, reason: "ai_disabled" };
  }

  if (getConfiguredProvider() !== "gemini") {
    return {
      ok: false,
      reason: "unsupported_provider",
      message: "Only the free-tier Gemini provider is enabled.",
    };
  }

  if (quotaExhaustedUntil > Date.now()) {
    return {
      ok: false,
      reason: "quota_exhausted",
      message: "Free-tier AI quota cooldown active.",
    };
  }

  if (customTestGenerator) {
    try {
      const testRaw = await customTestGenerator({
        systemInstruction,
        prompt,
        responseSchema,
      });

      if (typeof testRaw === "string") {
        const parsed = JSON.parse(stripJsonCodeFences(testRaw));
        return { ok: true, data: parsed, model: getConfiguredModel() || "gemini-2.5-flash" };
      }

      if (testRaw && typeof testRaw === "object") {
        return { ok: true, data: testRaw, model: getConfiguredModel() || "gemini-2.5-flash" };
      }

      return { ok: false, reason: "invalid_ai_output" };
    } catch (err) {
      if (err.status === 429 || err.code === "QUOTA_EXHAUSTED") {
        quotaExhaustedUntil = Date.now() + QUOTA_COOLDOWN_MS;
        return {
          ok: false,
          reason: "quota_exhausted",
          message: redactSecrets(err.message),
        };
      }
      if (err instanceof SyntaxError) {
        return {
          ok: false,
          reason: "invalid_ai_output",
          message: redactSecrets(err.message),
        };
      }
      return {
        ok: false,
        reason: "ai_unavailable",
        message: redactSecrets(err.message),
      };
    }
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    return { ok: false, reason: "not_configured" };
  }

  const resolved = await resolveAvailableFreeModel();
  if (!resolved.ok) {
    return resolved;
  }

  const timeoutMs = Number(process.env.AI_REQUEST_TIMEOUT_MS || 15000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const body = {
      ...(systemInstruction
        ? { systemInstruction: { parts: [{ text: systemInstruction }] } }
        : {}),
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature,
        maxOutputTokens,
        responseMimeType: "application/json",
        ...(responseSchema ? { responseSchema } : {}),
      },
    };

    const res = await fetch(
      `${GEMINI_API_BASE}/models/${encodeURIComponent(
        resolved.model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      }
    );

    if (res.status === 429) {
      quotaExhaustedUntil = Date.now() + QUOTA_COOLDOWN_MS;
      return {
        ok: false,
        reason: "quota_exhausted",
        message: "Gemini free-tier quota has been reached.",
      };
    }

    if (!res.ok) {
      const errData = await res.json().catch(() => null);
      return {
        ok: false,
        reason: "ai_unavailable",
        message: redactSecrets(
          errData?.error?.message || `Gemini API returned HTTP ${res.status}`
        ),
      };
    }

    const payload = await res.json();
    const candidateText =
      payload?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || "")
        .join("") || "";

    if (!candidateText.trim()) {
      return { ok: false, reason: "invalid_ai_output" };
    }

    const parsed = JSON.parse(stripJsonCodeFences(candidateText));
    return { ok: true, data: parsed, model: resolved.model };
  } catch (err) {
    if (err instanceof SyntaxError) {
      return {
        ok: false,
        reason: "invalid_ai_output",
        message: redactSecrets(err.message),
      };
    }
    return {
      ok: false,
      reason: "ai_unavailable",
      message:
        err.name === "AbortError"
          ? "AI request timed out."
          : redactSecrets(err.message),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function getAiStatus() {
  const enabled = isAiEnabled();
  const provider = getConfiguredProvider();
  const configured = Boolean(getApiKey());
  const configuredModel = getConfiguredModel();
  const inQuotaCooldown = quotaExhaustedUntil > Date.now();

  let available = false;
  let activeModel = configuredModel || null;
  let statusReason = null;

  if (!enabled) {
    statusReason = "ai_disabled";
  } else if (provider !== "gemini") {
    statusReason = "unsupported_provider";
  } else if (customTestGenerator) {
    available = !inQuotaCooldown;
    activeModel = configuredModel || "gemini-2.5-flash";
    if (inQuotaCooldown) statusReason = "quota_exhausted";
  } else if (!configured) {
    statusReason = "not_configured";
  } else if (inQuotaCooldown) {
    statusReason = "quota_exhausted";
  } else {
    const resolved = await resolveAvailableFreeModel();
    available = resolved.ok;
    if (resolved.ok) {
      activeModel = resolved.model;
    } else {
      statusReason = resolved.reason;
    }
  }

  return {
    aiEnabled: enabled,
    provider,
    freeTierOnly: true,
    configured,
    available,
    model: activeModel,
    quotaExhausted: inQuotaCooldown,
    statusReason,
    disclaimer:
      "AI-generated explanations are informational only. Final eligibility and application decisions are determined by the relevant government department.",
  };
}

function setGeneratorForTesting(fn) {
  customTestGenerator = fn;
  quotaExhaustedUntil = 0;
}

function resetProviderForTesting() {
  customTestGenerator = null;
  cachedVerifiedModel = null;
  cachedModelsList = [];
  modelCacheExpiresAt = 0;
  quotaExhaustedUntil = 0;
}

module.exports = {
  APPROVED_FREE_TIER_MODELS,
  generateJson,
  getAiStatus,
  resolveAvailableFreeModel,
  isFreeTierModelAllowed,
  redactSecrets,
  setGeneratorForTesting,
  resetProviderForTesting,
};
