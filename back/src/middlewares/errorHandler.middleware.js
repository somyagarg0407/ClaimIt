const crypto = require("crypto");

const GENERIC_SERVER_ERROR_MESSAGE =
  "Something went wrong. Please try again later.";

const SECRET_ENV_KEYS = [
  "JWT_SECRET",
  "OTP_HASH_SECRET",
  "MONGO_URI",
  "SMTP_PASS",
  "GMAIL_CLIENT_SECRET",
  "GMAIL_REFRESH_TOKEN",
  "GEMINI_API_KEY",
  "ADMIN_API_KEY",
];

const UNSAFE_MESSAGE_PATTERNS = [
  /[A-Za-z]:\\[^\s]+/,
  /(?:^|\s)\/(?:Users|home|var|app|usr|srv|opt|etc|tmp)\/[^\s]+/i,
  /node_modules/i,
  /mongodb(?:\+srv)?:\/\//i,
  /\bE11000\b/i,
  /Cast to ObjectId failed/i,
  /MongooseServerSelectionError/i,
  /\b(?:JWT_SECRET|OTP_HASH_SECRET|MONGO_URI|SMTP_PASS|GMAIL_CLIENT_SECRET|GMAIL_REFRESH_TOKEN|GEMINI_API_KEY|ADMIN_API_KEY)\b/,
  /\bat\s+[^\n]+\([^)]+:\d+:\d+\)/,
];

function redactSensitiveText(rawText, env = process.env) {
  if (!rawText) return "";
  let text = String(rawText);

  text = text
    .replace(/((?:mongodb(?:\+srv)?|smtps?):\/\/)([^/\s@]+)@/gi, "$1[REDACTED]@")
    .replace(/([?&](?:key|token|otp|password|secret|refresh_token|client_secret|access_token)=)[^&\s"']+/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)[A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]+/gi, "$1[REDACTED_JWT]")
    .replace(/(Bearer\s+)[A-Za-z0-9\-_.~+/=]{12,}/gi, "$1[REDACTED_TOKEN]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[REDACTED_JWT]")
    .replace(/\bya29\.[0-9A-Za-z_-]{12,}\b/g, "[REDACTED_OAUTH_TOKEN]")
    .replace(/\b1\/\/[0-9A-Za-z_-]{12,}\b/g, "[REDACTED_REFRESH_TOKEN]")
    .replace(/("(?:access_token|refresh_token|client_secret|id_token)"\s*:\s*")[^"]+(")/gi, "$1[REDACTED]$2")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_KEY]")
    .replace(/\b(pass(?:word)?|secret|token|refresh_token|client_secret|access_token)\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]");

  for (const envKey of SECRET_ENV_KEYS) {
    const secretVal = typeof env?.[envKey] === "string" ? env[envKey].trim() : "";
    if (secretVal && secretVal.length >= 4) {
      text = text.split(secretVal).join("[REDACTED_SECRET]");
    }
  }

  return text;
}

function stripLogControlChars(value) {
  return String(value).replace(/[\u0000-\u001F\u007F]+/g, "");
}

function sanitizeSingleLineLogField(rawValue, maxLength, env = process.env) {
  const firstLine = String(rawValue).split(/\r?\n/)[0];
  const withoutControlChars = stripLogControlChars(firstLine);
  return redactSensitiveText(withoutControlChars, env).slice(0, maxLength);
}

/**
 * Extracts bounded, single-line, secret-redacted diagnostic fields from an error.
 */
function sanitizeErrorParts(err, env = process.env) {
  const rawName =
    typeof err?.name === "string" && err.name.trim() ? err.name : "Error";
  const safeName =
    sanitizeSingleLineLogField(rawName, 80, env).trim() || "Error";

  const hasCode =
    (typeof err?.code === "string" && err.code.trim() !== "") ||
    typeof err?.code === "number";
  const safeCode = hasCode
    ? sanitizeSingleLineLogField(err.code, 64, env).trim()
    : "";

  const rawMessage = err?.message ? String(err.message) : "Unknown error";
  const safeMessage = sanitizeSingleLineLogField(rawMessage, 300, env);

  return {
    name: safeName,
    code: safeCode,
    message: safeMessage,
  };
}

/**
 * Formats an error into a concise, single-line diagnostic string with safe
 * error name/code and secret-redacted message (omitting raw multi-line provider
 * payloads such as verbose SMTP responses).
 */
function sanitizeErrorForLog(err, env = process.env) {
  const { name, code, message } = sanitizeErrorParts(err, env);
  return code ? `${name} (${code}): ${message}` : `${name}: ${message}`;
}

/**
 * Delegates unexpected controller errors to Express centralized errorHandler
 * while staying compatible with direct controller unit calls that omit `next`.
 */
function forwardUnexpectedError(err, req, res, next) {
  if (typeof next === "function") {
    return next(err);
  }
  return errorHandler(err, req, res, () => {});
}

function isSafeClientErrorMessage(message) {
  if (typeof message !== "string" || !message.trim()) return false;
  return !UNSAFE_MESSAGE_PATTERNS.some((re) => re.test(message));
}

function requestIdMiddleware(req, res, next) {
  req.requestId =
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : crypto.randomBytes(16).toString("hex");
  return next();
}

function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    code: "NOT_FOUND",
    message: "Requested API endpoint was not found.",
  });
}

function logServerError(err, req, errorId, statusCode) {
  const isProduction = process.env.NODE_ENV === "production";
  const safePath = stripLogControlChars(
    String(req?.originalUrl || req?.url || "/").split("?")[0]
  );
  const safeMethod = stripLogControlChars(
    String(req?.method || "GET").toUpperCase()
  );
  const { name: safeName, code: safeCode, message: safeMessage } =
    sanitizeErrorParts(err);

  if (isProduction) {
    const codeSegment = safeCode ? ` code=${safeCode}` : "";
    console.error(
      `[ServerError] errorId=${errorId} status=${statusCode} method=${safeMethod} path=${safePath} name=${safeName}${codeSegment} message=${safeMessage}`
    );
  } else {
    const fullRedactedMessage = redactSensitiveText(
      err?.message || "Unknown error"
    );
    const safeStack = redactSensitiveText(err?.stack || fullRedactedMessage);
    console.error(
      `[ServerError] errorId=${errorId} status=${statusCode} method=${safeMethod} path=${safePath}\n${safeStack}`
    );
  }
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err && err.statusCode === 403 && /CORS/i.test(err.message)) {
    return res.status(403).json({
      success: false,
      message: "Cross-origin request blocked by server policy.",
    });
  }

  if (
    err &&
    (err.type === "entity.parse.failed" ||
      (err instanceof SyntaxError && err.status === 400 && "body" in err))
  ) {
    return res.status(400).json({
      success: false,
      code: "INVALID_JSON",
      message: "Invalid JSON request body.",
    });
  }

  if (err && (err.type === "entity.too.large" || err.status === 413)) {
    return res.status(413).json({
      success: false,
      code: "PAYLOAD_TOO_LARGE",
      message: "Request payload is too large.",
    });
  }

  if (err && err.name === "CastError") {
    return res.status(400).json({
      success: false,
      code: "INVALID_ID",
      message: "Invalid identifier provided.",
    });
  }

  if (err && err.name === "ValidationError") {
    return res.status(400).json({
      success: false,
      code: "VALIDATION_ERROR",
      message: "Invalid input data.",
    });
  }

  if (err && err.code === 11000) {
    return res.status(409).json({
      success: false,
      code: "DUPLICATE_RESOURCE",
      message: "A record with these details already exists.",
    });
  }

  if (
    err &&
    (err.name === "MongoNetworkError" ||
      err.name === "MongoServerSelectionError" ||
      err.name === "MongoNotConnectedError")
  ) {
    const errorId = req?.requestId || crypto.randomUUID();
    logServerError(err, req, errorId, 503);
    return res.status(503).json({
      success: false,
      code: "SERVICE_UNAVAILABLE",
      message: "Service is temporarily unavailable. Please try again shortly.",
    });
  }

  const rawStatus = err?.statusCode ?? err?.status;
  const statusCode =
    Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599
      ? rawStatus
      : 500;

  if (statusCode < 500) {
    const clientMessage =
      err?.expose !== false && isSafeClientErrorMessage(err?.message)
        ? err.message
        : "Invalid request.";
    return res.status(statusCode).json({
      success: false,
      ...(typeof err?.code === "string" && err.code ? { code: err.code } : {}),
      message: clientMessage,
    });
  }

  const errorId = req?.requestId || crypto.randomUUID();
  logServerError(err, req, errorId, statusCode);

  return res.status(statusCode).json({
    success: false,
    code: "INTERNAL_SERVER_ERROR",
    message: GENERIC_SERVER_ERROR_MESSAGE,
    errorId,
  });
}

module.exports = {
  GENERIC_SERVER_ERROR_MESSAGE,
  redactSensitiveText,
  sanitizeErrorForLog,
  forwardUnexpectedError,
  isSafeClientErrorMessage,
  requestIdMiddleware,
  notFoundHandler,
  errorHandler,
  _internal: {
    logServerError,
    sanitizeErrorParts,
  },
};
