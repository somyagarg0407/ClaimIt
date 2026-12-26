const crypto = require("crypto");
const { sanitizeHeaderText } = require("../../templates/emailTemplates");

const GMAIL_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GMAIL_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const DEFAULT_EMAIL_TIMEOUT_MS = 10000;
const TOKEN_REFRESH_BUFFER_MS = 60 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PLACEHOLDER_PREFIX_RE = /^(?:your[_-]|<.*>)$/i;

function isPlaceholderConfigValue(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) return false;
  if (
    normalized === "your_gmail_client_id" ||
    normalized === "your_gmail_client_secret" ||
    normalized === "your_gmail_refresh_token" ||
    normalized === "your_gmail_sender_email" ||
    normalized === "your_smtp_username" ||
    normalized === "your_smtp_password_or_api_key"
  ) {
    return true;
  }
  return PLACEHOLDER_PREFIX_RE.test(normalized);
}

function parsePositiveInt(rawValue, fallback) {
  const parsed = Number(rawValue);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function createProviderError(message, { code, statusCode = 502, retryable = false } = {}) {
  const err = new Error(message);
  if (code) err.code = code;
  err.statusCode = statusCode;
  err.retryable = Boolean(retryable);
  return err;
}

function encodeMimeHeaderValue(value) {
  const clean = sanitizeHeaderText(value);
  if (!clean) return "";
  if (/[^\x20-\x7E]/.test(clean)) {
    const encoded = Buffer.from(clean, "utf8").toString("base64");
    return `=?UTF-8?B?${encoded}?=`;
  }
  return clean;
}

function formatFromHeader(fromName, fromEmail) {
  const cleanEmail = sanitizeHeaderText(fromEmail).toLowerCase();
  const cleanName = sanitizeHeaderText(fromName).replace(/"/g, "");
  if (!cleanName) return cleanEmail;
  const encodedName = /[^\x20-\x7E]/.test(cleanName)
    ? encodeMimeHeaderValue(cleanName)
    : `"${cleanName}"`;
  return `${encodedName} <${cleanEmail}>`;
}

function chunkBase64(text) {
  const b64 = Buffer.from(String(text || ""), "utf8").toString("base64");
  if (!b64) return "";
  const lines = b64.match(/.{1,76}/g);
  return lines ? lines.join("\r\n") : b64;
}

function buildRawMimeMessage({ from, to, replyTo, subject, text, html }) {
  const headers = [
    `From: ${from}`,
    `To: ${sanitizeHeaderText(to).toLowerCase()}`,
    ...(replyTo ? [`Reply-To: ${sanitizeHeaderText(replyTo).toLowerCase()}`] : []),
    `Subject: ${encodeMimeHeaderValue(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0",
  ];

  const hasText = typeof text === "string" && text.length > 0;
  const hasHtml = typeof html === "string" && html.length > 0;

  let body;
  if (hasText && hasHtml) {
    const boundary = `claimit_${crypto.randomBytes(12).toString("hex")}`;
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
    body = [
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      "Content-Transfer-Encoding: base64",
      "",
      chunkBase64(text),
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      "Content-Transfer-Encoding: base64",
      "",
      chunkBase64(html),
      `--${boundary}--`,
    ].join("\r\n");
  } else if (hasHtml) {
    headers.push('Content-Type: text/html; charset="UTF-8"');
    headers.push("Content-Transfer-Encoding: base64");
    body = chunkBase64(html);
  } else {
    headers.push('Content-Type: text/plain; charset="UTF-8"');
    headers.push("Content-Transfer-Encoding: base64");
    body = chunkBase64(hasText ? text : "");
  }

  const rawMessage = `${headers.join("\r\n")}\r\n\r\n${body}`;
  return Buffer.from(rawMessage, "utf8").toString("base64url");
}

function resolveGmailApiConfig(env = process.env) {
  const senderEmail = (env.GMAIL_SENDER_EMAIL || "").trim().toLowerCase();
  const clientId = (env.GMAIL_CLIENT_ID || "").trim();
  const clientSecret = (env.GMAIL_CLIENT_SECRET || "").trim();
  const refreshToken = (env.GMAIL_REFRESH_TOKEN || "").trim();
  const timeoutMs = parsePositiveInt(env.EMAIL_TIMEOUT_MS, DEFAULT_EMAIL_TIMEOUT_MS);

  const rawFromEmail = (env.EMAIL_FROM || "").trim().toLowerCase();
  const isPlaceholderFrom =
    !rawFromEmail ||
    /@yourdomain\.(?:com|example)$/i.test(rawFromEmail) ||
    /\.local$/i.test(rawFromEmail);

  const fromEmail =
    senderEmail && isPlaceholderFrom ? senderEmail : rawFromEmail || senderEmail || "";
  const fromName = sanitizeHeaderText(env.EMAIL_FROM_NAME || "ClaimIt");

  const hasValidCredentials =
    Boolean(senderEmail && EMAIL_PATTERN.test(senderEmail)) &&
    Boolean(clientId && clientSecret && refreshToken) &&
    !isPlaceholderConfigValue(senderEmail) &&
    !isPlaceholderConfigValue(clientId) &&
    !isPlaceholderConfigValue(clientSecret) &&
    !isPlaceholderConfigValue(refreshToken);

  return {
    provider: "gmail-api",
    scope: GMAIL_SEND_SCOPE,
    senderEmail,
    clientId,
    clientSecret,
    refreshToken,
    fromEmail,
    fromName,
    timeoutMs,
    configured: hasValidCredentials && Boolean(fromEmail),
    senderAligned:
      !senderEmail ||
      !fromEmail ||
      senderEmail.toLowerCase() === fromEmail.toLowerCase(),
  };
}

function buildCredentialFingerprint(cfg) {
  return crypto
    .createHash("sha256")
    .update(`${cfg.senderEmail}|${cfg.clientId}|${cfg.clientSecret}|${cfg.refreshToken}`)
    .digest("hex");
}

let cachedTokenState = null;
let inFlightTokenRefresh = null;
let customFetchForTesting = null;
let senderMismatchWarnedFingerprint = null;

function getFetchImpl() {
  if (typeof customFetchForTesting === "function") {
    return customFetchForTesting;
  }
  if (typeof globalThis.fetch === "function") {
    return globalThis.fetch.bind(globalThis);
  }
  throw createProviderError("Global fetch API is unavailable in this Node.js runtime.", {
    code: "FETCH_UNAVAILABLE",
    statusCode: 500,
    retryable: false,
  });
}

function setFetchForTesting(fetchFn) {
  customFetchForTesting = typeof fetchFn === "function" ? fetchFn : null;
}

function resetProviderState() {
  cachedTokenState = null;
  inFlightTokenRefresh = null;
  customFetchForTesting = null;
  senderMismatchWarnedFingerprint = null;
}

async function fetchWithTimeout(url, options, timeoutMs, timeoutMessage) {
  const fetchFn = getFetchImpl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetchFn(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (err) {
    if (err && (err.name === "AbortError" || err.code === "ABORT_ERR")) {
      throw createProviderError(timeoutMessage, {
        code: "ETIMEDOUT",
        statusCode: 504,
        retryable: true,
      });
    }
    const networkCode =
      typeof err?.code === "string" && err.code.trim()
        ? err.code.trim()
        : "GMAIL_NETWORK_ERROR";
    throw createProviderError(
      `Gmail API network request failed (${networkCode}).`,
      {
        code: networkCode,
        statusCode: 502,
        retryable: true,
      }
    );
  } finally {
    clearTimeout(timer);
  }
}

async function safeParseJson(response) {
  try {
    if (response && typeof response.json === "function") {
      return await response.json();
    }
  } catch {
    return null;
  }
  return null;
}

function classifyOAuthTokenError(status, payload) {
  const oauthError = String(payload?.error || "").trim().toLowerCase();

  if (oauthError === "invalid_grant") {
    return createProviderError(
      "Gmail OAuth refresh token is invalid, expired, or revoked.",
      {
        code: "GMAIL_REFRESH_TOKEN_INVALID",
        statusCode: 401,
        retryable: false,
      }
    );
  }

  if (oauthError === "invalid_client" || oauthError === "unauthorized_client") {
    return createProviderError(
      "Gmail OAuth client credentials are invalid or unauthorized.",
      {
        code: "GMAIL_OAUTH_CLIENT_INVALID",
        statusCode: 401,
        retryable: false,
      }
    );
  }

  if (oauthError === "invalid_scope") {
    return createProviderError(
      "Gmail OAuth refresh token lacks the required gmail.send scope.",
      {
        code: "GMAIL_INSUFFICIENT_SCOPE",
        statusCode: 403,
        retryable: false,
      }
    );
  }

  if (status === 429 || status >= 500) {
    return createProviderError(
      `Gmail OAuth token service temporarily failed (HTTP ${status}).`,
      {
        code: status === 429 ? "GMAIL_RATE_LIMITED" : "GMAIL_OAUTH_TEMPORARY_ERROR",
        statusCode: status,
        retryable: true,
      }
    );
  }

  return createProviderError(
    `Gmail OAuth token request failed (HTTP ${status}${oauthError ? `: ${oauthError}` : ""}).`,
    {
      code: "GMAIL_OAUTH_FAILED",
      statusCode: status >= 400 ? status : 401,
      retryable: false,
    }
  );
}

function classifyGmailSendError(status, payload) {
  const apiError = payload?.error || {};
  const firstReason = Array.isArray(apiError.errors) && apiError.errors[0]?.reason
    ? String(apiError.errors[0].reason).trim()
    : "";
  const reasonLower = firstReason.toLowerCase();

  if (
    status === 429 ||
    reasonLower === "ratelimitexceeded" ||
    reasonLower === "userratelimitexceeded" ||
    reasonLower === "quotaexceeded" ||
    reasonLower === "dailylimitexceeded"
  ) {
    return createProviderError(
      `Gmail API rate limit or quota exceeded (HTTP ${status}${firstReason ? `: ${firstReason}` : ""}).`,
      {
        code: "GMAIL_RATE_LIMITED",
        statusCode: 429,
        retryable: true,
      }
    );
  }

  if (status === 401) {
    return createProviderError("Gmail API authentication failed (HTTP 401).", {
      code: "GMAIL_AUTH_FAILED",
      statusCode: 401,
      retryable: false,
    });
  }

  if (
    status === 403 &&
    (reasonLower === "insufficientpermissions" ||
      String(apiError.status || "").toUpperCase() === "PERMISSION_DENIED")
  ) {
    return createProviderError(
      "Gmail API denied permission to send email (verify gmail.send scope and sender account).",
      {
        code: "GMAIL_INSUFFICIENT_SCOPE",
        statusCode: 403,
        retryable: false,
      }
    );
  }

  if (status >= 500 || reasonLower === "backenderror") {
    return createProviderError(
      `Gmail API temporary server error (HTTP ${status}).`,
      {
        code: "GMAIL_TEMPORARY_ERROR",
        statusCode: status,
        retryable: true,
      }
    );
  }

  return createProviderError(
    `Gmail API send request failed (HTTP ${status}${firstReason ? `: ${firstReason}` : ""}).`,
    {
      code: "GMAIL_SEND_FAILED",
      statusCode: status >= 400 ? status : 502,
      retryable: false,
    }
  );
}

async function refreshAccessToken(cfg) {
  const fingerprint = buildCredentialFingerprint(cfg);

  if (inFlightTokenRefresh && inFlightTokenRefresh.fingerprint === fingerprint) {
    return inFlightTokenRefresh.promise;
  }

  const refreshPromise = (async () => {
    const formBody = new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: cfg.refreshToken,
      grant_type: "refresh_token",
    }).toString();

    const res = await fetchWithTimeout(
      GMAIL_TOKEN_URL,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: formBody,
      },
      cfg.timeoutMs,
      `Gmail OAuth token request timed out after ${cfg.timeoutMs}ms.`
    );

    const payload = await safeParseJson(res);
    if (!res.ok) {
      throw classifyOAuthTokenError(res.status, payload);
    }

    const accessToken =
      typeof payload?.access_token === "string" ? payload.access_token.trim() : "";
    if (!accessToken) {
      throw createProviderError(
        "Gmail OAuth token response did not include an access token.",
        {
          code: "GMAIL_OAUTH_INVALID_RESPONSE",
          statusCode: 502,
          retryable: false,
        }
      );
    }

    const expiresInSec = Number(payload?.expires_in);
    const ttlMs =
      Number.isFinite(expiresInSec) && expiresInSec > 0
        ? Math.max(15000, expiresInSec * 1000 - TOKEN_REFRESH_BUFFER_MS)
        : 50 * 60 * 1000;

    cachedTokenState = {
      fingerprint,
      accessToken,
      expiresAtMs: Date.now() + ttlMs,
    };

    return accessToken;
  })();

  inFlightTokenRefresh = { fingerprint, promise: refreshPromise };
  try {
    return await refreshPromise;
  } finally {
    if (inFlightTokenRefresh && inFlightTokenRefresh.promise === refreshPromise) {
      inFlightTokenRefresh = null;
    }
  }
}

async function getAccessToken(cfg, { forceRefresh = false } = {}) {
  const fingerprint = buildCredentialFingerprint(cfg);
  if (
    !forceRefresh &&
    cachedTokenState &&
    cachedTokenState.fingerprint === fingerprint &&
    cachedTokenState.expiresAtMs > Date.now()
  ) {
    return cachedTokenState.accessToken;
  }
  return refreshAccessToken(cfg);
}

async function sendMessageWithAccessToken(rawMime, accessToken, timeoutMs) {
  const res = await fetchWithTimeout(
    GMAIL_SEND_URL,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ raw: rawMime }),
    },
    timeoutMs,
    `Gmail API send request timed out after ${timeoutMs}ms.`
  );

  const payload = await safeParseJson(res);
  return { res, payload };
}

async function sendMail({ to, subject, html, text, replyTo }, env = process.env) {
  const cfg = resolveGmailApiConfig(env);
  if (!cfg.configured) {
    throw createProviderError(
      "Email provider is not configured (missing GMAIL_SENDER_EMAIL, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, or GMAIL_REFRESH_TOKEN).",
      {
        code: "EMAIL_NOT_CONFIGURED",
        statusCode: 503,
        retryable: false,
      }
    );
  }

  const fingerprint = buildCredentialFingerprint(cfg);
  if (!cfg.senderAligned && senderMismatchWarnedFingerprint !== fingerprint) {
    senderMismatchWarnedFingerprint = fingerprint;
    console.warn(
      "[EmailService] EMAIL_FROM differs from authenticated GMAIL_SENDER_EMAIL; Gmail API sends from the authenticated account unless a verified Send-As alias exists."
    );
  }

  const fromHeader = formatFromHeader(cfg.fromName, cfg.fromEmail);
  const rawMime = buildRawMimeMessage({
    from: fromHeader,
    to,
    replyTo,
    subject,
    text,
    html,
  });

  let accessToken = await getAccessToken(cfg);
  let { res, payload } = await sendMessageWithAccessToken(
    rawMime,
    accessToken,
    cfg.timeoutMs
  );

  // If cached access token was rejected with 401, force-refresh once and retry.
  if (res.status === 401) {
    cachedTokenState = null;
    accessToken = await getAccessToken(cfg, { forceRefresh: true });
    ({ res, payload } = await sendMessageWithAccessToken(
      rawMime,
      accessToken,
      cfg.timeoutMs
    ));
  }

  if (!res.ok) {
    throw classifyGmailSendError(res.status, payload);
  }

  return {
    messageId: typeof payload?.id === "string" ? payload.id : "",
    threadId: typeof payload?.threadId === "string" ? payload.threadId : "",
    accepted: [sanitizeHeaderText(to).toLowerCase()],
  };
}

module.exports = {
  GMAIL_TOKEN_URL,
  GMAIL_SEND_URL,
  GMAIL_SEND_SCOPE,
  DEFAULT_EMAIL_TIMEOUT_MS,
  isPlaceholderConfigValue,
  resolveGmailApiConfig,
  buildRawMimeMessage,
  getAccessToken,
  sendMail,
  setFetchForTesting,
  resetProviderState,
};
