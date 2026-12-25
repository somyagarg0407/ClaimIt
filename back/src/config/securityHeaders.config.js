const helmet = require("helmet");
const os = require("os");

const PERMISSIONS_POLICY_VALUE = "camera=(), microphone=(), geolocation=()";
const GOOGLE_GSI_SCRIPT_SRC = "https://accounts.google.com/gsi/client";
const GOOGLE_GSI_STYLE_SRC = "https://accounts.google.com/gsi/style";
const GOOGLE_GSI_ORIGIN_PREFIX = "https://accounts.google.com/gsi/";
const GOOGLE_FONTS_STYLE_SRC = "https://fonts.googleapis.com";
const GOOGLE_FONTS_FONT_SRC = "https://fonts.gstatic.com";

const hstsMiddleware = helmet.strictTransportSecurity({
  maxAge: 31536000,
  includeSubDomains: false,
  preload: false,
});

function parseEnvBoolean(value, fallback = false) {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes") {
    return true;
  }
  if (normalized === "false" || normalized === "0" || normalized === "no" || normalized === "") {
    return false;
  }
  return fallback;
}

/**
 * Parses comma-separated additional connect-src origins (e.g. a dedicated
 * API origin when frontend and backend are hosted on separate domains).
 * Rejects wildcards, non-HTTP(S) protocols, and plaintext HTTP in production.
 */
function parseExtraConnectOrigins(rawValue, { isProduction = false } = {}) {
  if (typeof rawValue !== "string" || !rawValue.trim()) {
    return [];
  }

  const origins = [];
  const seen = new Set();

  for (const part of rawValue.split(",")) {
    const candidate = part.trim();
    if (!candidate || candidate.includes("*") || /[?#]/.test(candidate)) {
      continue;
    }

    let parsed;
    try {
      parsed = new URL(candidate);
    } catch {
      continue;
    }

    if (
      parsed.username !== "" ||
      parsed.password !== "" ||
      !parsed.hostname ||
      parsed.origin === "null" ||
      parsed.search !== "" ||
      parsed.hash !== ""
    ) {
      continue;
    }

    const isHttp = parsed.protocol === "http:";
    const isHttps = parsed.protocol === "https:";
    if (!isHttps && !(isHttp && !isProduction)) {
      continue;
    }

    if (!seen.has(parsed.origin)) {
      seen.add(parsed.origin);
      origins.push(parsed.origin);
    }
  }

  return origins;
}

function isPrivateLanIpv4(hostname) {
  const value = String(hostname || "").trim();
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(value);
  if (!match) return false;

  const rawOctets = match.slice(1);
  if (rawOctets.some((part) => part.length > 1 && part.startsWith("0"))) {
    return false;
  }

  const octets = rawOctets.map((part) => Number(part));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }

  const [a, b] = octets;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

function collectPrivateLanIps() {
  const nets = os.networkInterfaces();
  const ips = new Set();
  for (const ifaceList of Object.values(nets || {})) {
    for (const iface of ifaceList || []) {
      if (
        iface &&
        (iface.family === "IPv4" || iface.family === 4) &&
        !iface.internal &&
        isPrivateLanIpv4(iface.address)
      ) {
        ips.add(iface.address);
      }
    }
  }
  return [...ips].sort();
}

function extractRequestPrivateLanIps(req) {
  const ips = new Set();
  const candidates = [];

  if (typeof req?.headers?.host === "string" && req.headers.host.trim()) {
    candidates.push(`http://${req.headers.host.trim()}`);
  }
  if (typeof req?.headers?.origin === "string" && req.headers.origin.trim()) {
    candidates.push(req.headers.origin.trim());
  }

  for (const candidate of candidates) {
    try {
      const parsed = new URL(candidate);
      if (isPrivateLanIpv4(parsed.hostname)) {
        ips.add(parsed.hostname);
      }
    } catch {
      // Ignore malformed Host/Origin headers
    }
  }

  return [...ips].sort();
}

function buildCspDirectives({
  isProduction = process.env.NODE_ENV === "production",
  extraConnectSources = process.env.CSP_CONNECT_SOURCES,
  backendPort = process.env.PORT,
  lanIps = isProduction ? [] : collectPrivateLanIps(),
} = {}) {
  const connectSources = ["'self'", GOOGLE_GSI_ORIGIN_PREFIX];

  if (!isProduction) {
    const devPort = Number.isInteger(Number(backendPort)) && Number(backendPort) > 0
      ? Number(backendPort)
      : 5000;
    const pushUnique = (value) => {
      if (value && !connectSources.includes(value)) {
        connectSources.push(value);
      }
    };

    pushUnique(`http://localhost:${devPort}`);
    pushUnique(`http://127.0.0.1:${devPort}`);
    pushUnique("http://localhost:5173");
    pushUnique("http://127.0.0.1:5173");
    pushUnique("ws://localhost:5173");
    pushUnique("ws://127.0.0.1:5173");
    pushUnique("http://localhost:4173");
    pushUnique("http://127.0.0.1:4173");

    for (const rawIp of Array.isArray(lanIps) ? lanIps : []) {
      if (!isPrivateLanIpv4(rawIp)) continue;
      pushUnique(`http://${rawIp}:${devPort}`);
      pushUnique(`http://${rawIp}:5173`);
      pushUnique(`ws://${rawIp}:5173`);
      pushUnique(`http://${rawIp}:4173`);
    }
  }

  for (const origin of parseExtraConnectOrigins(extraConnectSources, { isProduction })) {
    if (!connectSources.includes(origin)) {
      connectSources.push(origin);
    }
  }

  const scriptSources = isProduction
    ? ["'self'", GOOGLE_GSI_SCRIPT_SRC]
    : ["'self'", "'unsafe-inline'", GOOGLE_GSI_SCRIPT_SRC];

  const directives = {
    defaultSrc: ["'self'"],
    scriptSrc: scriptSources,
    scriptSrcAttr: ["'none'"],
    styleSrc: ["'self'", "'unsafe-inline'", GOOGLE_FONTS_STYLE_SRC, GOOGLE_GSI_STYLE_SRC],
    imgSrc: ["'self'"],
    fontSrc: ["'self'", GOOGLE_FONTS_FONT_SRC],
    connectSrc: connectSources,
    frameSrc: [GOOGLE_GSI_ORIGIN_PREFIX],
    frameAncestors: ["'none'"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
  };

  if (isProduction) {
    directives.upgradeInsecureRequests = [];
  }

  return directives;
}

function createHelmetOptions({
  isProduction = process.env.NODE_ENV === "production",
  reportOnly = parseEnvBoolean(process.env.CSP_REPORT_ONLY, false),
  extraConnectSources = process.env.CSP_CONNECT_SOURCES,
  backendPort = process.env.PORT,
  lanIps,
} = {}) {
  return {
    contentSecurityPolicy: {
      useDefaults: false,
      reportOnly: Boolean(reportOnly),
      directives: buildCspDirectives({
        isProduction,
        extraConnectSources,
        backendPort,
        lanIps,
      }),
    },
    crossOriginEmbedderPolicy: false,
    // Google Identity Services popups (ux_mode: "popup") require window.opener access.
    crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
    crossOriginResourcePolicy: { policy: "same-origin" },
    originAgentCluster: true,
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    // Applied conditionally per-request only when req.secure is true (HTTPS/trusted proxy).
    strictTransportSecurity: false,
    xContentTypeOptions: true,
    xDnsPrefetchControl: { allow: false },
    xDownloadOptions: false,
    xFrameOptions: { action: "deny" },
    xPermittedCrossDomainPolicies: false,
    xPoweredBy: true,
    xXssProtection: false,
  };
}

const helmetMiddlewareCache = new Map();
const MAX_CACHE_ENTRIES = 16;

function getHelmetMiddlewareForRequest(req) {
  const isProduction = process.env.NODE_ENV === "production";
  const reportOnly = parseEnvBoolean(process.env.CSP_REPORT_ONLY, false);
  const extraConnectSources = String(process.env.CSP_CONNECT_SOURCES || "");
  const backendPort = String(process.env.PORT || "");
  const lanIps = isProduction
    ? []
    : [...new Set([...collectPrivateLanIps(), ...extractRequestPrivateLanIps(req)])].sort();

  const cacheKey = `${isProduction ? "prod" : "dev"}|${reportOnly ? "ro" : "en"}|${backendPort}|${extraConnectSources}|${lanIps.join(",")}`;
  let cached = helmetMiddlewareCache.get(cacheKey);
  if (!cached) {
    if (helmetMiddlewareCache.size >= MAX_CACHE_ENTRIES) {
      helmetMiddlewareCache.clear();
    }
    cached = helmet(
      createHelmetOptions({
        isProduction,
        reportOnly,
        extraConnectSources,
        backendPort,
        lanIps,
      })
    );
    helmetMiddlewareCache.set(cacheKey, cached);
  }
  return cached;
}

function securityHeadersMiddleware(req, res, next) {
  const helmetMw = getHelmetMiddlewareForRequest(req);
  helmetMw(req, res, (err) => {
    if (err) return next(err);

    res.setHeader("Permissions-Policy", PERMISSIONS_POLICY_VALUE);

    // Express req.secure respects X-Forwarded-Proto ONLY when trust proxy trusts the socket peer (SEC-03).
    if (req.secure) {
      return hstsMiddleware(req, res, next);
    }

    return next();
  });
}

module.exports = {
  PERMISSIONS_POLICY_VALUE,
  parseEnvBoolean,
  parseExtraConnectOrigins,
  isPrivateLanIpv4,
  collectPrivateLanIps,
  buildCspDirectives,
  createHelmetOptions,
  securityHeadersMiddleware,
};
