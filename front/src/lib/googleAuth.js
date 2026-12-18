const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";

let scriptLoadPromise = null;

function getGoogleClientId() {
  return String(import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim();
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

export { GIS_SCRIPT_SRC, getGoogleClientId, loadGoogleIdentityScript };
