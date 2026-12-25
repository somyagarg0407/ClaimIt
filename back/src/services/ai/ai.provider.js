const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";

// Approved free-tier Gemini Flash / Flash-Lite models prioritized by current availability.
// Arbitrary models and Pro/Ultra/Opus/Gemma tiers are rejected.
const APPROVED_FREE_TIER_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite",
  "gemini-3.1-flash-lite-preview",
  "gemini-3.5-flash",
  "gemini-flash-latest",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash-lite",
];

const MODEL_CACHE_TTL_MS = 15 * 60 * 1000;
const QUOTA_COOLDOWN_MS = 5 * 60 * 1000;
const RETRY_DELAY_MS = 800;

let cachedVerifiedModel = null;
let cachedModelsList = [];
let modelCacheExpiresAt = 0;
let lastConfiguredModel = null;
let quotaExhaustedUntil = 0;
let lastResolvedNote = null;
let customTestGenerator = null;
const unavailableModelsUntil = new Map();

function normalizeModelId(modelName) {
  return String(modelName || "")
    .replace(/^models\//i, "")
    .trim();
}

function markModelUnavailable(modelName, ttlMs = MODEL_CACHE_TTL_MS) {
  const short = normalizeModelId(modelName);
  if (!short) return;
  unavailableModelsUntil.set(short, Date.now() + ttlMs);
}

function isModelMarkedUnavailable(modelName) {
  const short = normalizeModelId(modelName);
  if (!short) return false;
  const expiresAt = unavailableModelsUntil.get(short);
  if (!expiresAt) return false;
  if (expiresAt <= Date.now()) {
    unavailableModelsUntil.delete(short);
    return false;
  }
  return true;
}

function isExplicitlyDisallowedTier(modelName) {
  const short = normalizeModelId(modelName).toLowerCase();
  if (!short) return false;
  return /(?:^|[-/])(pro|ultra|opus|gemma)(?:$|[-/])/i.test(short);
}

function classifyProviderHttpError(status, rawMessage = "") {
  const msg = redactSecrets(rawMessage);
  if (status === 401 || status === 403 || /api[_\s]?key.*invalid|permission denied/i.test(msg)) {
    return {
      reason: "auth_failed",
      retryable: false,
      message: msg || `Gemini authentication failed (HTTP ${status}).`,
    };
  }
  if (status === 429) {
    return {
      reason: "quota_exhausted",
      retryable: false,
      message: msg || "Gemini free-tier quota has been reached.",
    };
  }
  if (status === 400 || status === 422) {
    return {
      reason: "invalid_request",
      retryable: false,
      message: msg || `Gemini rejected the request payload (HTTP ${status}).`,
    };
  }
  if (status === 404) {
    return {
      reason: "model_unavailable",
      retryable: false,
      message: msg || "Configured Gemini model was not found.",
    };
  }
  if (status >= 500) {
    return {
      reason: "ai_unavailable",
      retryable: true,
      message: msg || `Gemini upstream server error (HTTP ${status}).`,
    };
  }
  return {
    reason: "ai_unavailable",
    retryable: false,
    message: msg || `Gemini API returned HTTP ${status}.`,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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
  return normalizeModelId(process.env.GEMINI_MODEL || "");
}

function isFreeTierModelAllowed(modelName) {
  const short = normalizeModelId(modelName).toLowerCase();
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
    const res = await fetch(`${GEMINI_API_BASE}/models`, {
      method: "GET",
      headers: { "x-goog-api-key": apiKey },
      signal: controller.signal,
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const classified = classifyProviderHttpError(
        res.status,
        errBody?.error?.message || `ListModels failed with status ${res.status}`
      );
      console.warn(
        `[AI Provider] endpoint=/v1beta/models status=${res.status} category=${classified.reason}`
      );
      const err = new Error(classified.message);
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
      .map((m) => normalizeModelId(m.name))
      .filter(Boolean);

    console.info(
      `[AI Provider] endpoint=/v1beta/models status=${res.status} category=ok count=${models.length}`
    );

    return models;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveAvailableFreeModel({ excludeModels = new Set(), forceRefresh = false } = {}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return { ok: false, reason: "not_configured", message: "GEMINI_API_KEY is not set." };
  }

  const configuredModel = getConfiguredModel();

  if (isExplicitlyDisallowedTier(configuredModel)) {
    return {
      ok: false,
      reason: "paid_model_blocked",
      message: `Configured model "${configuredModel}" is not permitted under the free-tier-only policy.`,
    };
  }

  const cacheValid =
    !forceRefresh &&
    modelCacheExpiresAt > Date.now() &&
    lastConfiguredModel === configuredModel;

  if (
    cacheValid &&
    cachedVerifiedModel &&
    !isModelMarkedUnavailable(cachedVerifiedModel) &&
    !excludeModels.has(cachedVerifiedModel)
  ) {
    return {
      ok: true,
      model: cachedVerifiedModel,
      availableModels: cachedModelsList,
      note: lastResolvedNote,
    };
  }

  try {
    const available =
      cacheValid && cachedModelsList.length > 0
        ? cachedModelsList
        : await fetchAvailableModelsForKey(apiKey);
    cachedModelsList = available;

    const isUsableCandidate = (candidate) =>
      available.includes(candidate) &&
      !isModelMarkedUnavailable(candidate) &&
      !excludeModels.has(candidate);

    let chosen = null;
    let note = null;

    if (configuredModel) {
      if (isFreeTierModelAllowed(configuredModel) && isUsableCandidate(configuredModel)) {
        chosen = configuredModel;
      } else {
        chosen = APPROVED_FREE_TIER_MODELS.find(isUsableCandidate) || null;
        if (chosen) {
          note = `Configured GEMINI_MODEL "${configuredModel}" is unavailable; automatically resolved to "${chosen}".`;
          console.warn(`[AI Provider] ${note}`);
        } else if (!isFreeTierModelAllowed(configuredModel)) {
          return {
            ok: false,
            reason: "paid_model_blocked",
            message: `Configured model "${configuredModel}" is not permitted and no approved free-tier fallback model is available.`,
          };
        } else {
          return {
            ok: false,
            reason: "model_unavailable",
            message: `Configured model "${configuredModel}" and all approved fallback models are unavailable for this API key.`,
          };
        }
      }
    } else {
      chosen = APPROVED_FREE_TIER_MODELS.find(isUsableCandidate) || null;
    }

    if (!chosen) {
      return {
        ok: false,
        reason: "model_unavailable",
        message: "No approved free-tier Gemini model is available for this API key.",
      };
    }

    const isTransientFallback =
      excludeModels.size > 0 &&
      configuredModel &&
      !isModelMarkedUnavailable(configuredModel) &&
      chosen !== configuredModel;

    if (!isTransientFallback) {
      cachedVerifiedModel = chosen;
      lastConfiguredModel = configuredModel;
      lastResolvedNote = note;
      modelCacheExpiresAt = Date.now() + MODEL_CACHE_TTL_MS;
    }

    return { ok: true, model: chosen, availableModels: available, note };
  } catch (err) {
    if (err.name === "AbortError") {
      console.error("[AI Provider] ListModels timed out.");
      return { ok: false, reason: "timeout", message: "Model discovery request timed out." };
    }
    const classified = err.status
      ? classifyProviderHttpError(err.status, err.message)
      : {
          reason: /fetch failed|ECONN|ENOTFOUND|ETIMEDOUT/i.test(err.message || "")
            ? "network_error"
            : "ai_unavailable",
          message: redactSecrets(err.message),
        };
    if (classified.reason === "quota_exhausted") {
      quotaExhaustedUntil = Date.now() + QUOTA_COOLDOWN_MS;
    }
    console.error(`[AI Provider] resolveAvailableFreeModel failed (${classified.reason}):`, classified.message);
    return {
      ok: false,
      reason: classified.reason,
      message: classified.message,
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

  const timeoutMs = Number(process.env.AI_REQUEST_TIMEOUT_MS || 15000);
  const maxAttempts = 2;
  const maxModelFallbacks = 4;
  const excludedModels = new Set();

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

  for (let modelHop = 0; modelHop < maxModelFallbacks; modelHop += 1) {
    const resolved = await resolveAvailableFreeModel({ excludeModels: excludedModels });
    if (!resolved.ok) {
      return resolved;
    }

    let switchModelOn404 = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const selectedModel = normalizeModelId(resolved.model);
      const endpointPath = `/v1beta/models/${encodeURIComponent(selectedModel)}:generateContent`;

      try {
        const res = await fetch(
          `${GEMINI_API_BASE}/models/${encodeURIComponent(
            selectedModel
          )}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify(body),
            signal: controller.signal,
          }
        );

        if (!res.ok) {
          const errData = await res.json().catch(() => null);
          const rawErrMsg =
            errData?.error?.message || `Gemini API returned HTTP ${res.status}`;
          const classified = classifyProviderHttpError(res.status, rawErrMsg);

          console.warn(
            `[AI Provider] model=${selectedModel} endpoint=${endpointPath} status=${res.status} category=${classified.reason}`
          );

          if (classified.reason === "quota_exhausted") {
            quotaExhaustedUntil = Date.now() + QUOTA_COOLDOWN_MS;
          }
          if (classified.reason === "model_unavailable") {
            markModelUnavailable(selectedModel);
            excludedModels.add(selectedModel);
            cachedVerifiedModel = null;
            console.warn(
              `[AI Provider] Model "${selectedModel}" returned HTTP 404 (${classified.message}); trying next available model.`
            );
            switchModelOn404 = true;
            break;
          }

          if (classified.retryable && attempt < maxAttempts) {
            console.warn(
              `[AI Provider] Transient HTTP ${res.status} on "${selectedModel}" (attempt ${attempt}); retrying after ${RETRY_DELAY_MS}ms.`
            );
            await sleep(RETRY_DELAY_MS);
            continue;
          }

          if (res.status === 503 && modelHop + 1 < maxModelFallbacks) {
            excludedModels.add(selectedModel);
            cachedVerifiedModel = null;
            switchModelOn404 = true;
            console.warn(
              `[AI Provider] Persistent HTTP 503 on "${selectedModel}"; trying alternate live model.`
            );
            break;
          }

          console.error(
            `[AI Provider] generateContent failed (${classified.reason}, HTTP ${res.status}):`,
            classified.message
          );
          return {
            ok: false,
            reason: classified.reason,
            message: classified.message,
          };
        }

        const payload = await res.json();
        const candidateText =
          payload?.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || "")
            .join("") || "";

        if (!candidateText.trim()) {
          console.warn(
            `[AI Provider] model=${selectedModel} endpoint=${endpointPath} status=${res.status} category=invalid_ai_output`
          );
          return {
            ok: false,
            reason: "invalid_ai_output",
            message: "AI provider returned an empty response.",
          };
        }

        const parsed = JSON.parse(stripJsonCodeFences(candidateText));
        console.info(
          `[AI Provider] model=${selectedModel} endpoint=${endpointPath} status=${res.status} category=ok`
        );
        return { ok: true, data: parsed, model: selectedModel };
      } catch (err) {
        if (err instanceof SyntaxError) {
          console.warn(
            `[AI Provider] model=${selectedModel} endpoint=${endpointPath} status=200 category=invalid_ai_output:`,
            redactSecrets(err.message)
          );
          return {
            ok: false,
            reason: "invalid_ai_output",
            message: redactSecrets(err.message),
          };
        }

        const isTimeout = err.name === "AbortError";
        const isNetwork =
          !isTimeout &&
          /fetch failed|ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|socket/i.test(
            err.message || ""
          );

        if ((isTimeout || isNetwork) && attempt < maxAttempts) {
          console.warn(
            `[AI Provider] model=${selectedModel} endpoint=${endpointPath} status=none category=${
              isTimeout ? "timeout" : "network_error"
            } attempt=${attempt}; retrying.`
          );
          await sleep(RETRY_DELAY_MS);
          continue;
        }

        if ((isTimeout || isNetwork) && modelHop + 1 < maxModelFallbacks) {
          excludedModels.add(selectedModel);
          switchModelOn404 = true;
          console.warn(
            `[AI Provider] model=${selectedModel} endpoint=${endpointPath} category=${
              isTimeout ? "timeout" : "network_error"
            } persisted; trying alternate live model.`
          );
          break;
        }

        const reason = isTimeout ? "timeout" : isNetwork ? "network_error" : "ai_unavailable";
        const safeMsg = isTimeout
          ? `AI request timed out after ${timeoutMs}ms.`
          : redactSecrets(err.message);
        console.error(
          `[AI Provider] model=${selectedModel} endpoint=${endpointPath} status=none category=${reason}:`,
          safeMsg
        );
        return {
          ok: false,
          reason,
          message: safeMsg,
        };
      } finally {
        clearTimeout(timer);
      }
    }

    if (!switchModelOn404) {
      break;
    }
  }

  return {
    ok: false,
    reason: "model_unavailable",
    message: "No accessible free-tier Gemini model succeeded on generateContent.",
  };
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
  lastConfiguredModel = null;
  quotaExhaustedUntil = 0;
  lastResolvedNote = null;
  unavailableModelsUntil.clear();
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
