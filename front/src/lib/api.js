import { AUTH_EXPIRED_EVENT } from "./authHelpers.js";

const DEFAULT_TIMEOUT_MS = 20000;

function normalizeBaseUrl(rawUrl) {
  return String(rawUrl || "").trim().replace(/\/+$/, "");
}

function isLocalHostname(hostname) {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
    /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
    /^172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(hostname)
  );
}

function resolveApiBaseUrl({ envUrl = import.meta.env?.VITE_API_URL, locationObj } = {}) {
  const configured = normalizeBaseUrl(envUrl);
  if (configured) {
    return configured;
  }

  const loc =
    locationObj || (typeof window !== "undefined" ? window.location : null);

  if (loc) {
    const protocol = loc.protocol || "http:";
    const hostname = loc.hostname || "localhost";

    if (protocol === "http:" && isLocalHostname(hostname)) {
      return `http://${hostname}:5000/api`;
    }

    // Never fall back to http://localhost on a deployed HTTPS origin (mixed-content
    // block on mobile/desktop browsers); prefer same-origin /api proxy if used.
    if (protocol === "https:") {
      return `${loc.origin.replace(/\/+$/, "")}/api`;
    }
  }

  return "http://localhost:5000/api";
}

const API_BASE_URL = resolveApiBaseUrl();

function normalizeEndpoint(endpoint) {
  const raw = String(endpoint || "").trim();
  if (!raw) return "";
  return raw.startsWith("/") ? raw : `/${raw}`;
}

function buildUserFriendlyHttpMessage(status, serverMessage) {
  if (typeof serverMessage === "string" && serverMessage.trim()) {
    if (status >= 500 && /internal server error/i.test(serverMessage)) {
      return "The server is temporarily unavailable. Please try again in a moment.";
    }
    return serverMessage.trim();
  }

  if (status === 400) return "Please check your details and try again.";
  if (status === 401) return "Authentication failed. Please sign in again.";
  if (status === 403) return "You do not have permission to perform this action.";
  if (status === 404) return "Requested resource was not found.";
  if (status === 409) return "An account or record with these details already exists.";
  if (status === 429) return "Too many requests right now. Please wait a moment and try again.";
  if (status >= 500) return "The server is temporarily unavailable. Please try again in a moment.";
  return "Something went wrong. Please try again.";
}

function classifyNetworkError(error, timedOut) {
  if (timedOut) {
    const err = new Error(
      "The server took too long to respond. Please check your connection and try again."
    );
    err.code = "TIMEOUT";
    err.isNetworkError = true;
    return err;
  }

  if (error?.name === "AbortError") {
    return error;
  }

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    const err = new Error(
      "You appear to be offline. Please check your mobile data or Wi-Fi and try again."
    );
    err.code = "OFFLINE";
    err.isNetworkError = true;
    return err;
  }

  const err = new Error(
    "Unable to reach the ClaimIt server. Check your internet connection or try again shortly."
  );
  err.code = "NETWORK_ERROR";
  err.isNetworkError = true;
  err.cause = error;
  return err;
}

/*
  Central API helper for ClaimIt.

  Normalizes base URLs, handles mobile LAN origins safely, enforces a clean
  timeout, and translates raw browser network/CORS errors into clear feedback.
*/
async function apiRequest(endpoint, options = {}) {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, signal: externalSignal, ...fetchOptions } =
    options;

  const headers = {
    "Content-Type": "application/json",
    ...(fetchOptions.headers || {}),
  };

  const controller = new AbortController();
  let timedOut = false;

  const timeoutId =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  function onExternalAbort() {
    controller.abort();
  }

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${normalizeEndpoint(endpoint)}`, {
      ...fetchOptions,
      headers,
      signal: controller.signal,
    });
  } catch (networkErr) {
    throw classifyNetworkError(networkErr, timedOut);
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }

  let data = null;

  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const error = new Error(
      buildUserFriendlyHttpMessage(response.status, data?.message)
    );

    error.status = response.status;
    error.data = data;
    error.code = data?.code || `HTTP_${response.status}`;

    const hadAuthHeader = Boolean(headers.Authorization || headers.authorization);
    const isAuthEndpoint =
      endpoint.startsWith("/auth/login") ||
      endpoint.startsWith("/auth/register") ||
      endpoint.startsWith("/auth/google") ||
      endpoint.startsWith("/auth/logout");
    const isReauthError =
      data?.code === "INVALID_PASSWORD" ||
      data?.code === "INVALID_GOOGLE_REAUTH";

    if (
      response.status === 401 &&
      hadAuthHeader &&
      !isAuthEndpoint &&
      !isReauthError &&
      typeof window !== "undefined"
    ) {
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
    }

    throw error;
  }

  return data;
}

export {
  API_BASE_URL,
  apiRequest,
  resolveApiBaseUrl,
  normalizeEndpoint,
  buildUserFriendlyHttpMessage,
};
