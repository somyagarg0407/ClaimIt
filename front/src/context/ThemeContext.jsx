import { createContext, useContext, useEffect, useState } from "react";

const ThemeContext = createContext(null);

/**
 * Global theme provider — supports "light" | "dark".
 *
 * Persistence strategy:
 *   1. Read from localStorage ("claimit-theme") on mount.
 *   2. If no saved preference, fall back to prefers-color-scheme.
 *   3. Persist every change back to localStorage.
 */
function getInitialTheme() {
  try {
    const stored = localStorage.getItem("claimit-theme");
    if (stored === "dark" || stored === "light") return stored;
  } catch {
    // localStorage may be unavailable in restricted environments
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(getInitialTheme);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    root.style.colorScheme = theme;
    try {
      localStorage.setItem("claimit-theme", theme);
    } catch {
      // ignore
    }
  }, [theme]);

  function toggleTheme() {
    const root = document.documentElement;
    root.classList.add("theme-transitioning");
    window.setTimeout(() => {
      root.classList.remove("theme-transitioning");
    }, 240);
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside <ThemeProvider>");
  return ctx;
}

// eslint-disable-next-line react-refresh/only-export-components
export { ThemeProvider, useTheme };
