import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { apiRequest } from "@/lib/api";
import { useOptionalToast } from "@/context/ToastContext";
import {
  AUTH_EXPIRED_EVENT,
  AUTH_TOKEN_KEY,
  executeLogoutFlow,
  getStoredToken,
  isAuthRejectionError,
  setStoredToken,
} from "@/lib/authHelpers";

const AuthContext = createContext(null);

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => getStoredToken());
  const [loading, setLoading] = useState(() => Boolean(getStoredToken()));
  const [authError, setAuthError] = useState(null);

  // Tracks which token already has a verified user object in memory so
  // login/googleLogin do not trigger a redundant /users/me round-trip.
  const verifiedTokenRef = useRef(null);
  const sessionClearedRef = useRef(false);
  const logoutPromiseRef = useRef(null);
  const mountedRef = useRef(true);
  const toast = useOptionalToast();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clearSession = useCallback(() => {
    sessionClearedRef.current = true;
    verifiedTokenRef.current = null;
    setStoredToken(null);
    if (!mountedRef.current) return;
    setToken(null);
    setUser(null);
    setAuthError(null);
    setLoading(false);
  }, []);

  const restoreSession = useCallback(async (activeToken) => {
    const targetToken = activeToken ?? getStoredToken();

    if (!targetToken) {
      verifiedTokenRef.current = null;
      if (mountedRef.current) {
        setUser(null);
        setAuthError(null);
        setLoading(false);
      }
      return null;
    }

    if (mountedRef.current) {
      setLoading(true);
      setAuthError(null);
    }

    try {
      const data = await apiRequest("/users/me", {
        headers: {
          Authorization: `Bearer ${targetToken}`,
        },
      });

      verifiedTokenRef.current = targetToken;
      sessionClearedRef.current = false;
      if (mountedRef.current) {
        setUser(data.user);
        setAuthError(null);
      }
      return data.user;
    } catch (error) {
      if (!mountedRef.current) return null;

      if (isAuthRejectionError(error)) {
        // Genuine 401/403/404 invalidation — clear stored credentials.
        verifiedTokenRef.current = null;
        setStoredToken(null);
        setToken(null);
        setUser(null);
        setAuthError(null);
      } else {
        // Transient network/server failure — preserve stored token so the user
        // is not logged out and can retry restoration cleanly.
        verifiedTokenRef.current = null;
        setUser(null);
        setAuthError(
          error?.message ||
            "Unable to verify your session right now. Please check your connection and try again."
        );
      }
      return null;
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  /*
    Restore authentication on app startup / browser refresh when a stored
    token is present. Skip if the current token was just verified via login.
  */
  useEffect(() => {
    if (!token) {
      verifiedTokenRef.current = null;
      setUser(null);
      setAuthError(null);
      setLoading(false);
      return;
    }

    if (verifiedTokenRef.current === token && user) {
      setLoading(false);
      return;
    }

    restoreSession(token);
  }, [token, user, restoreSession]);

  /*
    Keep auth state synchronized across explicit session expiration events
    and browser tabs.
  */
  useEffect(() => {
    function handleAuthExpired() {
      clearSession();
    }

    function handleStorage(event) {
      if (event.key !== AUTH_TOKEN_KEY) return;
      const nextToken = getStoredToken();
      if (!nextToken) {
        clearSession();
      } else if (nextToken !== token) {
        verifiedTokenRef.current = null;
        sessionClearedRef.current = false;
        setToken(nextToken);
      }
    }

    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
      window.removeEventListener("storage", handleStorage);
    };
  }, [clearSession, token]);

  const login = useCallback(async (email, password, remember = false) => {
    const data = await apiRequest("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email,
        password,
      }),
    });

    verifiedTokenRef.current = data.token;
    sessionClearedRef.current = false;
    setStoredToken(data.token, { remember: Boolean(remember) });
    if (mountedRef.current) {
      setAuthError(null);
      setToken(data.token);
      setUser(data.user);
      setLoading(false);
    }

    return data;
  }, []);

  const authenticateWithGoogle = useCallback(async (credential, mode) => {
    const data = await apiRequest("/auth/google", {
      method: "POST",
      body: JSON.stringify({ credential, mode }),
    });

    verifiedTokenRef.current = data.token;
    sessionClearedRef.current = false;
    setStoredToken(data.token, { remember: true });
    if (mountedRef.current) {
      setAuthError(null);
      setToken(data.token);
      setUser(data.user);
      setLoading(false);
    }

    return data;
  }, []);

  const loginWithGoogle = useCallback(
    (credential) => authenticateWithGoogle(credential, "login"),
    [authenticateWithGoogle]
  );

  const registerWithGoogle = useCallback(
    (credential) => authenticateWithGoogle(credential, "register"),
    [authenticateWithGoogle]
  );

  const register = useCallback(async (fullName, email, password) => {
    const data = await apiRequest("/auth/register", {
      method: "POST",
      body: JSON.stringify({
        fullName,
        email,
        password,
      }),
    });

    return data;
  }, []);

  const refreshUser = useCallback(async () => {
    if (!token) return null;
    try {
      const data = await apiRequest("/users/me", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      verifiedTokenRef.current = token;
      if (mountedRef.current) {
        setUser(data.user);
        setAuthError(null);
      }
      return data.user;
    } catch (error) {
      if (isAuthRejectionError(error)) {
        clearSession();
      }
      return null;
    }
  }, [token, clearSession]);

  const logout = useCallback(
    ({ skipServerRevoke = false } = {}) => {
      const candidateToken = sessionClearedRef.current
        ? null
        : getStoredToken() || token || verifiedTokenRef.current;

      if (!candidateToken && !skipServerRevoke && logoutPromiseRef.current) {
        return logoutPromiseRef.current;
      }

      const promise = executeLogoutFlow({
        activeToken: candidateToken,
        skipServerRevoke,
        clearLocalSession: clearSession,
        requestFn: apiRequest,
        onRevocationWarning: (notice) => {
          toast?.warning?.(notice.title, notice.description);
        },
      }).finally(() => {
        if (logoutPromiseRef.current === promise) {
          logoutPromiseRef.current = null;
        }
      });

      logoutPromiseRef.current = promise;
      return promise;
    },
    [token, clearSession, toast]
  );

  const retrySessionRestore = useCallback(() => {
    const activeToken = token || getStoredToken();
    if (!activeToken) {
      clearSession();
      return Promise.resolve(null);
    }
    return restoreSession(activeToken);
  }, [token, clearSession, restoreSession]);

  const applySessionUpdate = useCallback((nextToken, nextUser) => {
    const remember = Boolean(
      typeof window !== "undefined" &&
        window.localStorage?.getItem(AUTH_TOKEN_KEY)
    );
    if (nextToken) {
      verifiedTokenRef.current = nextToken;
      sessionClearedRef.current = false;
      setStoredToken(nextToken, { remember });
    }
    if (!mountedRef.current) return;
    if (nextToken) setToken(nextToken);
    if (nextUser) setUser(nextUser);
    setAuthError(null);
  }, []);

  const authStatus = loading
    ? "initializing"
    : token && user
      ? "authenticated"
      : "unauthenticated";

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      authStatus,
      authError,
      isAuthenticated: Boolean(token && user),
      login,
      loginWithGoogle,
      registerWithGoogle,
      register,
      logout,
      refreshUser,
      retrySessionRestore,
      applySessionUpdate,
    }),
    [
      user,
      token,
      loading,
      authStatus,
      authError,
      login,
      loginWithGoogle,
      registerWithGoogle,
      register,
      logout,
      refreshUser,
      retrySessionRestore,
      applySessionUpdate,
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }

  return context;
}

// eslint-disable-next-line react-refresh/only-export-components
export { AuthProvider, useAuth };
