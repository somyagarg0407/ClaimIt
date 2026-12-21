const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";

let scriptLoadPromise = null;

function getGoogleClientId() {
  return String(import.meta.env?.VITE_GOOGLE_CLIENT_ID || "").trim();
}

function isLocalhostOrigin(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

/**
 * Checks browser context for common mobile Google OAuth blockers:
 * 1. Non-localhost HTTP origins (e.g., http://192.168.x.x:5173), which
 *    Google Identity Services rejects unless served over HTTPS or localhost.
 * 2. Embedded social-app WebViews (Instagram, Facebook, LinkedIn, etc.)
 *    where Google blocks OAuth popups.
 */
function getGoogleOriginContextWarning({ locationObj, userAgent } = {}) {
  const loc =
    locationObj || (typeof window !== "undefined" ? window.location : null);
  const ua =
    userAgent || (typeof navigator !== "undefined" ? navigator.userAgent || "" : "");

  if (loc && loc.protocol === "http:" && !isLocalhostOrigin(loc.hostname)) {
    return "Google Sign-In requires HTTPS (or localhost for local development). Please open ClaimIt via HTTPS or sign in with email and password.";
  }

  if (/\b(FBAN|FBAV|Instagram|Line\/|LinkedInApp)\b/i.test(ua)) {
    return "Google Sign-In may be blocked inside in-app browsers. Tap the menu and open ClaimIt in Chrome or Safari, or sign in with email.";
  }

  return null;
}

/**
 * Dynamically loads Google's official Identity Services (GIS) script once.
 * Resets the cached promise on load failure so callers can retry safely.
 */
function loadGoogleIdentityScript() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.reject(new Error("Browser environment is required."));
  }

  if (window.google?.accounts?.id) {
    return Promise.resolve(window.google);
  }

  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_SRC}"]`);

    if (existing) {
      if (window.google?.accounts?.id) {
        resolve(window.google);
        return;
      }
      existing.addEventListener(
        "load",
        () => {
          if (window.google?.accounts?.id) resolve(window.google);
          else {
            scriptLoadPromise = null;
            reject(new Error("Google Identity Services failed to initialize."));
          }
        },
        { once: true }
      );
      existing.addEventListener(
        "error",
        () => {
          scriptLoadPromise = null;
          reject(new Error("Could not load Google Sign-In script."));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.accounts?.id) {
        resolve(window.google);
      } else {
        scriptLoadPromise = null;
        reject(new Error("Google Identity Services failed to initialize."));
      }
    };
    script.onerror = () => {
      scriptLoadPromise = null;
      script.remove();
      reject(new Error("Could not load Google Sign-In script."));
    };
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

export {
  GIS_SCRIPT_SRC,
  getGoogleClientId,
  getGoogleOriginContextWarning,
  loadGoogleIdentityScript,
};
