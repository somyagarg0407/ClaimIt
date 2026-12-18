import { createContext, useContext, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

const AuthContext = createContext(null);

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => {
    return localStorage.getItem("claimit_token");
  });
  const [loading, setLoading] = useState(true);

  /*
    Restore the authentication state when the application starts.

    If a token exists, verify it with the backend before considering
    the user authenticated.
  */
  useEffect(() => {
    async function restoreSession() {
      if (!token) {
        setLoading(false);
        return;
      }

      try {
        /*
          Fetch the complete authenticated user profile.

          /users/me returns the user's profile data without
          exposing the password hash.
        */
        const data = await apiRequest("/users/me", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        setUser(data.user);
      } catch {
        /*
          If the token is invalid or expired, remove it so the
          frontend does not continue treating the user as logged in.
        */
        localStorage.removeItem("claimit_token");
        setToken(null);
        setUser(null);
      } finally {
        setLoading(false);
      }
    }

    restoreSession();
  }, [token]);

  async function login(email, password) {
    const data = await apiRequest("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email,
        password,
      }),
    });

    /*
      Store the JWT so protected API requests can authenticate
      the current user.
    */
    localStorage.setItem("claimit_token", data.token);

    setToken(data.token);
    setUser(data.user);

    return data;
  }

  async function loginWithGoogle(credential) {
    const data = await apiRequest("/auth/google", {
      method: "POST",
      body: JSON.stringify({ credential }),
    });

    localStorage.setItem("claimit_token", data.token);

    setToken(data.token);
    setUser(data.user);

    return data;
  }

  async function register(fullName, email, password) {
    const data = await apiRequest("/auth/register", {
      method: "POST",
      body: JSON.stringify({
        fullName,
        email,
        password,
      }),
    });

    return data;
  }

  async function refreshUser() {
    if (!token) return null;
    try {
      const data = await apiRequest("/users/me", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      setUser(data.user);
      return data.user;
    } catch {
      return null;
    }
  }

  function logout() {
    localStorage.removeItem("claimit_token");
    setToken(null);
    setUser(null);
  }

  const value = {
    user,
    token,
    loading,
    isAuthenticated: Boolean(token && user),
    login,
    loginWithGoogle,
    register,
    logout,
    refreshUser,
  };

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
