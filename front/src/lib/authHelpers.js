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
