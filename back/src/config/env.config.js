const { parseTrustProxyConfig } = require("./proxy.config");
const { parseExtraConnectOrigins } = require("./securityHeaders.config");

const MIN_PRODUCTION_JWT_SECRET_LENGTH = 32;
const MIN_DEV_JWT_SECRET_LENGTH = 8;
const MIN_PRODUCTION_OTP_SECRET_LENGTH = 32;
const MIN_DEV_OTP_SECRET_LENGTH = 16;

const PLACEHOLDER_SECRET_VALUES = new Set([
  "your_jwt_secret",
  "jwt_secret",
  "secret",
  "changeme",
  "change_me",
  "replace_me",
  "placeholder",
  "default_secret",
  "generate_a_strong_random_secret_at_least_32_chars",
  "your_mongodb_connection_string",
  "your_google_client_id",
  "your_smtp_username",
  "your_smtp_password_or_api_key",
  "your_gmail_sender_email",
  "your_gmail_client_id",
  "your_gmail_client_secret",
  "your_gmail_refresh_token",
]);

function isPlaceholderValue(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) return false;
  if (PLACEHOLDER_SECRET_VALUES.has(normalized)) return true;
  if (/^your[_-]/i.test(normalized) || /^<.*>$/.test(normalized)) return true;
  return false;
}

function hasLowCharacterDiversity(secret) {
  return new Set(String(secret || "")).size < 4;
}

function stripTrailingSlashes(origin) {
  return String(origin || "").trim().replace(/\/+$/, "");
}

function parseOriginUrl(rawOrigin) {
  const trimmed = String(rawOrigin || "").trim();
  if (!trimmed) return null;

  // Reject query parameters or fragments even if empty (e.g., "https://claimit.in?" or "...#")
  if (/[?#]/.test(trimmed)) {
    return null;
  }

  // Strip trailing slashes so valid origins like "https://claimit.in///" parse cleanly,
  // while non-root paths like "https://claimit.in/app/" still produce pathname "/app"
  const withoutTrailingSlashes = stripTrailingSlashes(trimmed);
  if (!withoutTrailingSlashes || !/^https?:\/\//i.test(withoutTrailingSlashes)) {
    return null;
  }

  // Reject embedded credentials in the URL authority (including empty username/password like https://@host)
  if (/^https?:\/\/[^/]*@/i.test(withoutTrailingSlashes)) {
    return null;
  }

  try {
    const parsed = new URL(withoutTrailingSlashes);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.username !== "" || parsed.password !== "") {
      return null;
    }
    if (!parsed.hostname || parsed.origin === "null") {
      return null;
    }
    if (parsed.pathname !== "/" || parsed.search !== "" || parsed.hash !== "") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Canonicalizes a valid HTTP/HTTPS origin using the WHATWG URL API (`parsed.origin`),
 * normalizing hostname casing, default ports (:80 / :443), and trailing slashes while
 * preserving non-default ports and distinct protocols. Returns "" for invalid origins.
 */
function normalizeOrigin(origin) {
  const parsed = parseOriginUrl(origin);
  return parsed ? parsed.origin : "";
}

/**
 * Validates backend startup environment configuration without ever logging or
 * exposing secret values in error messages or summaries.
 */
function validateStartupConfig({ env = process.env } = {}) {
  const errors = [];
  const warnings = [];
  const isProduction = env.NODE_ENV === "production";

  // 1. Port validation (optional; defaults to 5000)
  if (env.PORT !== undefined && String(env.PORT).trim() !== "") {
    const portNum = Number(env.PORT);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      errors.push("PORT must be an integer between 1 and 65535.");
    }
  }

  // 2. MongoDB connection URI (required core)
  const mongoUri = typeof env.MONGO_URI === "string" ? env.MONGO_URI.trim() : "";
  if (!mongoUri) {
    errors.push("MONGO_URI is required to connect to MongoDB.");
  } else if (isPlaceholderValue(mongoUri)) {
    errors.push("MONGO_URI is set to an insecure placeholder value.");
  } else if (!/^mongodb(?:\+srv)?:\/\/.+/i.test(mongoUri)) {
    errors.push("MONGO_URI must start with mongodb:// or mongodb+srv://.");
  }

  // 3. JWT secret (required core)
  const jwtSecret = typeof env.JWT_SECRET === "string" ? env.JWT_SECRET.trim() : "";
  if (!jwtSecret) {
    errors.push("JWT_SECRET is required.");
  } else if (isPlaceholderValue(jwtSecret)) {
    errors.push("JWT_SECRET is set to an insecure placeholder value.");
  } else if (isProduction) {
    if (jwtSecret.length < MIN_PRODUCTION_JWT_SECRET_LENGTH) {
      errors.push(
        `JWT_SECRET must be at least ${MIN_PRODUCTION_JWT_SECRET_LENGTH} characters in production.`
      );
    } else if (hasLowCharacterDiversity(jwtSecret)) {
      errors.push("JWT_SECRET has insufficient character diversity for production.");
    }
  } else if (jwtSecret.length < MIN_DEV_JWT_SECRET_LENGTH) {
    errors.push(
      `JWT_SECRET must be at least ${MIN_DEV_JWT_SECRET_LENGTH} characters.`
    );
  } else if (jwtSecret.length < MIN_PRODUCTION_JWT_SECRET_LENGTH) {
    warnings.push(
      `JWT_SECRET is shorter than ${MIN_PRODUCTION_JWT_SECRET_LENGTH} characters; use at least ${MIN_PRODUCTION_JWT_SECRET_LENGTH} random characters in production.`
    );
  }

  // 4. OTP HMAC secret (required in production; validated if provided in dev)
  const otpSecret =
    typeof env.OTP_HASH_SECRET === "string" ? env.OTP_HASH_SECRET.trim() : "";
  if (otpSecret) {
    if (isPlaceholderValue(otpSecret)) {
      errors.push("OTP_HASH_SECRET is set to an insecure placeholder value.");
    } else if (
      isProduction &&
      otpSecret.length < MIN_PRODUCTION_OTP_SECRET_LENGTH
    ) {
      errors.push(
        `OTP_HASH_SECRET must be at least ${MIN_PRODUCTION_OTP_SECRET_LENGTH} characters in production.`
      );
    } else if (!isProduction && otpSecret.length < MIN_DEV_OTP_SECRET_LENGTH) {
      errors.push(
        `OTP_HASH_SECRET must be at least ${MIN_DEV_OTP_SECRET_LENGTH} characters.`
      );
    }
  } else if (isProduction) {
    errors.push("OTP_HASH_SECRET is required in production.");
  } else {
    warnings.push(
      "OTP_HASH_SECRET is not set; local registration OTP endpoints will fail closed (503) until configured."
    );
  }

  // 5. Reverse-proxy trust configuration (SEC-03)
  try {
    parseTrustProxyConfig(env.TRUST_PROXY);
  } catch (proxyErr) {
    errors.push(proxyErr.message);
  }

  // 6. Frontend / CORS origins (required in production)
  const configuredOrigins = [
    env.CLIENT_URL,
    ...(typeof env.ALLOWED_ORIGINS === "string" ? env.ALLOWED_ORIGINS.split(",") : []),
  ]
    .map((v) => String(v || "").trim())
    .filter(Boolean);

  if (isProduction && configuredOrigins.length === 0) {
    errors.push(
      "CLIENT_URL or ALLOWED_ORIGINS must define at least one frontend origin in production."
    );
  }

  for (const rawOrigin of configuredOrigins) {
    const parsed = parseOriginUrl(rawOrigin);
    if (!parsed) {
      errors.push(
        "Invalid frontend CORS origin configured: must be a valid http:// or https:// origin without credentials, path, query, or fragment."
      );
    } else if (isProduction && parsed.protocol === "http:") {
      warnings.push(
        `Frontend origin "${parsed.origin}" uses plaintext http:// in production; prefer https://.`
      );
    }
  }

  // 7. Google OAuth (optional feature; validated when configured)
  const googleClientId =
    typeof env.GOOGLE_CLIENT_ID === "string" ? env.GOOGLE_CLIENT_ID.trim() : "";
  const googleOAuthConfigured = Boolean(googleClientId);
  if (googleClientId) {
    if (isPlaceholderValue(googleClientId)) {
      errors.push("GOOGLE_CLIENT_ID is set to a placeholder value.");
    } else if (/\s/.test(googleClientId) || googleClientId.length < 10) {
      errors.push("GOOGLE_CLIENT_ID format is invalid.");
    }
  } else {
    warnings.push(
      "GOOGLE_CLIENT_ID is not set; Google OAuth endpoints will return 503 until configured."
    );
  }

  // 8. Gmail API Email Delivery (optional integration; graceful 503 when unconfigured)
  if (env.EMAIL_TIMEOUT_MS !== undefined && String(env.EMAIL_TIMEOUT_MS).trim() !== "") {
    const emailTimeout = Number(env.EMAIL_TIMEOUT_MS);
    if (!Number.isInteger(emailTimeout) || emailTimeout < 1 || emailTimeout > 120000) {
      errors.push("EMAIL_TIMEOUT_MS must be an integer between 1 and 120000.");
    }
  }

  const gmailSenderEmail =
    typeof env.GMAIL_SENDER_EMAIL === "string" ? env.GMAIL_SENDER_EMAIL.trim() : "";
  const gmailClientId =
    typeof env.GMAIL_CLIENT_ID === "string" ? env.GMAIL_CLIENT_ID.trim() : "";
  const gmailClientSecret =
    typeof env.GMAIL_CLIENT_SECRET === "string" ? env.GMAIL_CLIENT_SECRET.trim() : "";
  const gmailRefreshToken =
    typeof env.GMAIL_REFRESH_TOKEN === "string" ? env.GMAIL_REFRESH_TOKEN.trim() : "";

  const gmailFields = [
    ["GMAIL_SENDER_EMAIL", gmailSenderEmail],
    ["GMAIL_CLIENT_ID", gmailClientId],
    ["GMAIL_CLIENT_SECRET", gmailClientSecret],
    ["GMAIL_REFRESH_TOKEN", gmailRefreshToken],
  ];

  let hasInvalidGmailField = false;
  let hasPlaceholderGmailField = false;
  for (const [key, val] of gmailFields) {
    if (val && isPlaceholderValue(val)) {
      hasPlaceholderGmailField = true;
      if (isProduction) {
        errors.push(`${key} is set to a placeholder value.`);
        hasInvalidGmailField = true;
      }
    }
  }

  if (gmailSenderEmail && !isPlaceholderValue(gmailSenderEmail)) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(gmailSenderEmail)) {
      errors.push("GMAIL_SENDER_EMAIL must be a valid email address.");
      hasInvalidGmailField = true;
    }
  }

  if (gmailClientId && !isPlaceholderValue(gmailClientId)) {
    if (/\s/.test(gmailClientId) || gmailClientId.length < 10) {
      errors.push("GMAIL_CLIENT_ID format is invalid.");
      hasInvalidGmailField = true;
    }
  }

  if (gmailClientSecret && !isPlaceholderValue(gmailClientSecret)) {
    if (/\s/.test(gmailClientSecret) || gmailClientSecret.length < 8) {
      errors.push("GMAIL_CLIENT_SECRET format is invalid.");
      hasInvalidGmailField = true;
    }
  }

  if (gmailRefreshToken && !isPlaceholderValue(gmailRefreshToken)) {
    if (/\s/.test(gmailRefreshToken) || gmailRefreshToken.length < 10) {
      errors.push("GMAIL_REFRESH_TOKEN format is invalid.");
      hasInvalidGmailField = true;
    }
  }

  if (gmailClientId && googleClientId && gmailClientId === googleClientId) {
    warnings.push(
      "GMAIL_CLIENT_ID matches GOOGLE_CLIENT_ID; keep Gmail API OAuth credentials independent from Google Sign-In credentials."
    );
  }

  const anyGmailSet = gmailFields.some(([, val]) => Boolean(val));
  const allGmailSet = gmailFields.every(([, val]) => Boolean(val));
  const emailConfigured =
    allGmailSet && !hasInvalidGmailField && !hasPlaceholderGmailField;

  if (hasPlaceholderGmailField && !isProduction) {
    warnings.push(
      "Gmail API credentials are set to placeholder values in development; email endpoints will return 503 EMAIL_NOT_CONFIGURED until configured in .env."
    );
  } else if (anyGmailSet && !allGmailSet) {
    warnings.push(
      "Gmail API configuration is incomplete (GMAIL_SENDER_EMAIL, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN must all be set); email delivery will remain disabled."
    );
  } else if (!anyGmailSet) {
    const hasLegacySmtp = Boolean(
      String(env.SMTP_USER || "").trim() ||
        String(env.SMTP_PASS || "").trim() ||
        String(env.SMTP_HOST || "").trim()
    );
    if (hasLegacySmtp) {
      warnings.push(
        "Legacy SMTP_* variables are set without Gmail API credentials; SMTP delivery has been replaced by Gmail API and email endpoints will return 503 until Gmail API credentials are configured."
      );
    } else {
      warnings.push(
        "Gmail API email credentials are not configured; email verification and contact delivery will return 503 until configured."
      );
    }
  }

  // 9. Gemini AI (optional integration; deterministic fallback remains active)
  const aiEnabled = String(env.AI_ENABLED || "true").toLowerCase() !== "false";
  const geminiKey =
    typeof env.GEMINI_API_KEY === "string" ? env.GEMINI_API_KEY.trim() : "";
  const aiConfigured = aiEnabled && Boolean(geminiKey) && !isPlaceholderValue(geminiKey);
  if (aiEnabled && !aiConfigured) {
    warnings.push(
      "GEMINI_API_KEY is not set; AI discovery and chat will run in deterministic fallback mode."
    );
  }

  // 10. CSP extra connect-src entries (advisory warning if insecure/invalid entries ignored)
  if (typeof env.CSP_CONNECT_SOURCES === "string" && env.CSP_CONNECT_SOURCES.trim()) {
    const rawParts = env.CSP_CONNECT_SOURCES.split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const accepted = parseExtraConnectOrigins(env.CSP_CONNECT_SOURCES, {
      isProduction,
    });
    if (accepted.length < rawParts.length) {
      warnings.push(
        "CSP_CONNECT_SOURCES contains invalid, wildcard, credential-bearing, or insecure entries that will be ignored."
      );
    }
  }

  // 11. Account deletion transaction advisory (Phase 09 / non-blocking warning)
  if (isProduction && env.REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE !== "true") {
    warnings.push(
      "REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE is not set to 'true' in production; set it to 'true' on MongoDB Replica Set / Atlas deployments."
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    summary: {
      nodeEnv: env.NODE_ENV || "development",
      googleOAuthConfigured,
      emailConfigured,
      emailProvider: "gmail-api",
      aiEnabled,
      aiConfigured,
    },
  };
}

function assertValidStartupConfig({ env = process.env, logger = console } = {}) {
  const result = validateStartupConfig({ env });

  for (const warning of result.warnings) {
    logger.warn(`[Config] Warning: ${warning}`);
  }

  if (!result.valid) {
    const err = new Error(
      `Startup configuration validation failed:\n- ${result.errors.join("\n- ")}`
    );
    err.code = "INVALID_STARTUP_CONFIG";
    err.validationErrors = result.errors;
    throw err;
  }

  return result;
}

module.exports = {
  MIN_PRODUCTION_JWT_SECRET_LENGTH,
  MIN_DEV_JWT_SECRET_LENGTH,
  MIN_PRODUCTION_OTP_SECRET_LENGTH,
  MIN_DEV_OTP_SECRET_LENGTH,
  isPlaceholderValue,
  normalizeOrigin,
  parseOriginUrl,
  validateStartupConfig,
  assertValidStartupConfig,
};
