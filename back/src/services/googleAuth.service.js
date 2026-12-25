const { OAuth2Client } = require("google-auth-library");

const ALLOWED_ISSUERS = new Set([
  "accounts.google.com",
  "https://accounts.google.com",
]);

let cachedClientId = null;
let cachedClient = null;

function createAuthError(message, statusCode, code) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function getOAuthClient(clientId) {
  if (!cachedClient || cachedClientId !== clientId) {
    cachedClient = new OAuth2Client(clientId);
    cachedClientId = clientId;
  }
  return cachedClient;
}

/**
 * Verifies a Google Identity Services ID token on the backend and extracts
 * normalized verified profile claims.
 *
 * Optionally accepts a custom `verifyFn` for unit/integration testing without
 * network calls; production calls use `OAuth2Client.verifyIdToken`.
 */
async function verifyGoogleCredential(
  credential,
  { clientId = process.env.GOOGLE_CLIENT_ID, verifyFn, maxTokenAgeSeconds } = {}
) {
  const normalizedClientId = String(clientId || "").trim();
  if (!normalizedClientId) {
    throw createAuthError(
      "Google authentication is not configured on the server.",
      503,
      "GOOGLE_AUTH_NOT_CONFIGURED"
    );
  }

  if (typeof credential !== "string" || credential.trim().length === 0) {
    throw createAuthError(
      "Google credential token is required.",
      400,
      "MISSING_GOOGLE_CREDENTIAL"
    );
  }

  let payload;
  try {
    if (typeof verifyFn === "function") {
      payload = await verifyFn(credential.trim(), normalizedClientId);
    } else {
      const client = getOAuthClient(normalizedClientId);
      const ticket = await client.verifyIdToken({
        idToken: credential.trim(),
        audience: normalizedClientId,
      });
      payload = ticket.getPayload();
    }
  } catch (err) {
    if (err && err.statusCode) {
      throw err;
    }
    throw createAuthError(
      "Invalid or expired Google authentication token.",
      401,
      "INVALID_GOOGLE_TOKEN"
    );
  }

  if (!payload || typeof payload !== "object") {
    throw createAuthError(
      "Invalid Google authentication payload.",
      401,
      "INVALID_GOOGLE_PAYLOAD"
    );
  }

  if (payload.aud !== normalizedClientId) {
    throw createAuthError(
      "Google token audience mismatch.",
      401,
      "INVALID_GOOGLE_AUDIENCE"
    );
  }

  if (!ALLOWED_ISSUERS.has(String(payload.iss || ""))) {
    throw createAuthError(
      "Invalid Google token issuer.",
      401,
      "INVALID_GOOGLE_ISSUER"
    );
  }

  if (
    typeof payload.exp !== "number" ||
    payload.exp * 1000 <= Date.now()
  ) {
    throw createAuthError(
      "Google authentication token has expired.",
      401,
      "EXPIRED_GOOGLE_TOKEN"
    );
  }

  if (
    typeof maxTokenAgeSeconds === "number" &&
    maxTokenAgeSeconds > 0 &&
    typeof payload.iat === "number" &&
    Date.now() - payload.iat * 1000 > maxTokenAgeSeconds * 1000
  ) {
    throw createAuthError(
      "Google verification token is too old for this action. Please sign in with Google again.",
      401,
      "STALE_GOOGLE_REAUTH"
    );
  }

  if (typeof payload.sub !== "string" || payload.sub.trim().length === 0) {
    throw createAuthError(
      "Google account identifier is missing.",
      401,
      "MISSING_GOOGLE_SUBJECT"
    );
  }

  if (typeof payload.email !== "string" || payload.email.trim().length === 0) {
    throw createAuthError(
      "Google account email is missing.",
      400,
      "MISSING_GOOGLE_EMAIL"
    );
  }

  if (payload.email_verified !== true) {
    throw createAuthError(
      "Google account email address is not verified.",
      403,
      "UNVERIFIED_GOOGLE_EMAIL"
    );
  }

  const email = payload.email.trim().toLowerCase();
  const fullName = String(payload.name || email.split("@")[0] || "ClaimIt User").trim();
  const profilePicture =
    typeof payload.picture === "string" && payload.picture.trim()
      ? payload.picture.trim()
      : undefined;

  return {
    googleId: payload.sub.trim(),
    email,
    emailVerified: true,
    fullName,
    profilePicture,
  };
}

module.exports = {
  verifyGoogleCredential,
  _internal: {
    ALLOWED_ISSUERS,
    createAuthError,
  },
};
