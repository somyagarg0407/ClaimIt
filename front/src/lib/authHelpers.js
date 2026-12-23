export const AUTH_TOKEN_KEY = "claimit_token";
export const AUTH_EXPIRED_EVENT = "claimit:auth-expired";

/**
 * Safely read the stored JWT from localStorage (Remember Me) or
 * sessionStorage (current browser tab/session).
 */
export function getStoredToken() {
  try {
    if (typeof window === "undefined") return null;
    const localToken = window.localStorage?.getItem(AUTH_TOKEN_KEY);
    if (localToken && localToken.trim()) return localToken;
    const sessionToken = window.sessionStorage?.getItem(AUTH_TOKEN_KEY);
    if (sessionToken && sessionToken.trim()) return sessionToken;
    return null;
  } catch {
    return null;
  }
}

/**
 * Safely persist or clear the JWT across localStorage / sessionStorage.
 * When `remember` is true, persists in localStorage across browser restarts.
 * When `remember` is false, persists in sessionStorage across page refreshes
 * in the current session without lingering after the browser/tab closes.
 */
export function setStoredToken(token, { remember = true } = {}) {
  try {
    if (typeof window === "undefined") return;
    if (!token) {
      window.localStorage?.removeItem(AUTH_TOKEN_KEY);
      window.sessionStorage?.removeItem(AUTH_TOKEN_KEY);
      return;
    }

    if (remember) {
      window.localStorage?.setItem(AUTH_TOKEN_KEY, token);
      window.sessionStorage?.removeItem(AUTH_TOKEN_KEY);
    } else {
      window.sessionStorage?.setItem(AUTH_TOKEN_KEY, token);
      window.localStorage?.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // Ignore storage quota/privacy-mode errors cleanly.
  }
}

/**
 * Returns true only for genuine authentication/identity rejection errors
 * (401 Unauthorized, 403 Forbidden, or 404 User Not Found during /users/me).
 * Network errors, timeouts, and 5xx server failures return false so a valid
 * stored session is never wiped during a temporary outage.
 */
export function isAuthRejectionError(error) {
  const status = error?.status;
  return status === 401 || status === 403 || status === 404;
}

/**
 * Determines what ProtectedRoute should render given the current auth lifecycle.
 * Prevents premature redirects to /login while session restoration is active.
 */
export function resolveProtectedRouteState({
  isAuthenticated,
  loading,
  hasToken,
  authError,
}) {
  if (loading) {
    return "loading";
  }

  if (isAuthenticated) {
    return "allow";
  }

  if (hasToken && authError) {
    return "error";
  }

  return "redirect";
}

const inFlightRevocations = new WeakMap();

function getInFlightMapForRequestFn(requestFn) {
  let tokenMap = inFlightRevocations.get(requestFn);
  if (!tokenMap) {
    tokenMap = new Map();
    inFlightRevocations.set(requestFn, tokenMap);
  }
  return tokenMap;
}

/**
 * Revokes the active JWT server-side via POST /api/auth/logout and returns
 * a structured outcome without throwing so local logout is never blocked.
 *
 * - 200 OK -> { ok: true, revoked: true, confirmed: true, reason: "revoked" }
 * - 401 -> treated as effectively revoked ({ ok: true, revoked: true, alreadyInvalid: true })
 * - timeout / network error / 5xx -> { ok: false, revoked: false, confirmed: false, ... }
 */
export async function revokeSessionOnServer(token, requestFn) {
  const cleanToken = typeof token === "string" ? token.trim() : "";
  if (!cleanToken || typeof requestFn !== "function") {
    return {
      ok: false,
      revoked: false,
      confirmed: false,
      alreadyInvalid: false,
      skipped: true,
      reason: "no_token",
      status: null,
    };
  }

  const tokenMap = getInFlightMapForRequestFn(requestFn);
  if (tokenMap.has(cleanToken)) {
    return tokenMap.get(cleanToken);
  }

  const requestPromise = (async () => {
    try {
      await requestFn("/auth/logout", {
        method: "POST",
        keepalive: true,
        timeoutMs: 5000,
        headers: {
          Authorization: `Bearer ${cleanToken}`,
        },
      });
      return {
        ok: true,
        revoked: true,
        confirmed: true,
        alreadyInvalid: false,
        skipped: false,
        reason: "revoked",
        status: 200,
      };
    } catch (err) {
      if (err?.status === 401) {
        return {
          ok: true,
          revoked: true,
          confirmed: true,
          alreadyInvalid: true,
          skipped: false,
          reason: "already_invalid",
          status: 401,
        };
      }

      if (err?.code === "TIMEOUT" || err?.name === "AbortError") {
        return {
          ok: false,
          revoked: false,
          confirmed: false,
          alreadyInvalid: false,
          skipped: false,
          reason: "timeout",
          status: null,
          errorCode: err?.code || "TIMEOUT",
          message: err?.message || "Server logout request timed out.",
        };
      }

      if (
        err?.isNetworkError ||
        err?.code === "OFFLINE" ||
        err?.code === "NETWORK_ERROR" ||
        (err?.name === "TypeError" && !err?.status)
      ) {
        return {
          ok: false,
          revoked: false,
          confirmed: false,
          alreadyInvalid: false,
          skipped: false,
          reason: "network_error",
          status: null,
          errorCode: err?.code || "NETWORK_ERROR",
          message: err?.message || "Network error during server logout.",
        };
      }

      const status = typeof err?.status === "number" ? err.status : null;
      return {
        ok: false,
        revoked: false,
        confirmed: false,
        alreadyInvalid: false,
        skipped: false,
        reason: status !== null && status >= 500 ? "server_error" : status !== null ? "http_error" : "unknown_error",
        status,
        errorCode: err?.code || (status !== null ? `HTTP_${status}` : "LOGOUT_ERROR"),
        message: err?.message || "Could not confirm server sign-out.",
      };
    } finally {
      tokenMap.delete(cleanToken);
    }
  })();

  tokenMap.set(cleanToken, requestPromise);
  return requestPromise;
}

/**
 * Returns a non-blocking user warning message when server revocation could not
 * be confirmed, or null when revocation succeeded (including 401 already-invalid)
 * or was intentionally skipped.
 */
export function getLogoutWarningNotice(revocationResult) {
  if (!revocationResult || revocationResult.ok || revocationResult.skipped) {
    return null;
  }

  return {
    title: "Signed out on this device",
    description:
      revocationResult.reason === "timeout"
        ? "Server sign-out confirmation timed out. Your session was cleared here; if you used a shared device, try signing in and out again once reconnected."
        : "Server sign-out could not be confirmed right now. Your session was cleared on this device.",
  };
}

/**
 * Runs immediate synchronous local logout first, then performs server-side
 * JWT revocation (unless skipped or missing token) and notifies the caller
 * if server-side revocation could not be confirmed.
 */
export async function executeLogoutFlow({
  activeToken,
  skipServerRevoke = false,
  clearLocalSession,
  requestFn,
  onRevocationWarning,
}) {
  if (typeof clearLocalSession === "function") {
    clearLocalSession();
  }

  if (skipServerRevoke) {
    return {
      ok: false,
      revoked: false,
      confirmed: false,
      alreadyInvalid: false,
      skipped: true,
      reason: "skipped",
      status: null,
    };
  }

  const result = await revokeSessionOnServer(activeToken, requestFn);
  const warningNotice = getLogoutWarningNotice(result);
  if (warningNotice && typeof onRevocationWarning === "function") {
    onRevocationWarning(warningNotice, result);
  }
  return result;
}
