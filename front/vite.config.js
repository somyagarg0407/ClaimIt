import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import fs from "fs";
import os from "os";
import path from "path";

const COMMON_SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-DNS-Prefetch-Control": "off",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

function extractStrictHttpsOrigin(rawUrl) {
  const candidate = String(rawUrl || "").trim();
  if (!candidate || candidate.includes("*") || /[?#]/.test(candidate)) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:") return null;
    if (
      parsed.username !== "" ||
      parsed.password !== "" ||
      !parsed.hostname ||
      parsed.origin === "null" ||
      parsed.search !== "" ||
      parsed.hash !== ""
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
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

function extractDevLocalOrigin(rawUrl) {
  const candidate = String(rawUrl || "").trim();
  if (!candidate || candidate.includes("*") || /[?#]/.test(candidate)) return null;
  try {
    const parsed = new URL(candidate);
    if (
      parsed.username !== "" ||
      parsed.password !== "" ||
      !parsed.hostname ||
      parsed.origin === "null" ||
      parsed.search !== "" ||
      parsed.hash !== ""
    ) {
      return null;
    }
    if (parsed.protocol === "https:") {
      return parsed.origin;
    }
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        isPrivateLanIpv4(parsed.hostname))
    ) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

function parsePrivateLanHostHeader(hostHeader, fallbackPort) {
  if (typeof hostHeader !== "string" || !hostHeader.trim()) return null;
  const trimmed = hostHeader.trim();
  if (/[/?#@\s]/.test(trimmed)) return null;
  try {
    const parsed = new URL(`http://${trimmed}`);
    if (!isPrivateLanIpv4(parsed.hostname)) return null;
    const portNum = parsed.port ? Number(parsed.port) : fallbackPort;
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) return null;
    return { ip: parsed.hostname, port: portNum };
  } catch {
    return null;
  }
}

function buildConnectSrcDirective(baseSources, extraOrigin) {
  const sources = [];
  const pushUnique = (value) => {
    if (value && !sources.includes(value)) {
      sources.push(value);
    }
  };
  for (const src of baseSources) {
    pushUnique(src);
  }
  if (Array.isArray(extraOrigin)) {
    for (const src of extraOrigin) {
      pushUnique(src);
    }
  } else {
    pushUnique(extraOrigin);
  }
  return `connect-src ${sources.join(" ")}`;
}

// Dev CSP allows Vite React Refresh preamble ('unsafe-inline' in script-src)
// and local/private-LAN API + HMR WebSocket origins. Production builds omit these.
function buildDevCsp({
  lanIps = collectPrivateLanIps(),
  devPort = 5173,
  apiPort = 5000,
  extraDevOrigin = null,
} = {}) {
  const safeDevPort =
    Number.isInteger(Number(devPort)) && Number(devPort) > 0 ? Number(devPort) : 5173;
  const safeApiPort =
    Number.isInteger(Number(apiPort)) && Number(apiPort) > 0 ? Number(apiPort) : 5000;

  const baseSources = [
    "'self'",
    "https://accounts.google.com/gsi/",
    `http://localhost:${safeApiPort}`,
    `http://127.0.0.1:${safeApiPort}`,
    `http://localhost:${safeDevPort}`,
    `http://127.0.0.1:${safeDevPort}`,
    `ws://localhost:${safeDevPort}`,
    `ws://127.0.0.1:${safeDevPort}`,
  ];

  for (const rawIp of Array.isArray(lanIps) ? lanIps : []) {
    if (!isPrivateLanIpv4(rawIp)) continue;
    baseSources.push(
      `http://${rawIp}:${safeApiPort}`,
      `http://${rawIp}:${safeDevPort}`,
      `ws://${rawIp}:${safeDevPort}`
    );
  }

  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/client",
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style",
    "img-src 'self'",
    "font-src 'self' https://fonts.gstatic.com",
    buildConnectSrcDirective(baseSources, extractDevLocalOrigin(extraDevOrigin)),
    "frame-src https://accounts.google.com/gsi/",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const DEV_CSP = buildDevCsp();

// Local preview serves the production dist/ bundle over HTTP: keep strict
// script-src without 'unsafe-inline', while allowing local/LAN HTTP API testing
// and any configured HTTPS VITE_API_URL origin.
function buildPreviewCsp(
  extraHttpsOrigin,
  {
    lanIps = [],
    previewPort = 4173,
    apiPort = 5000,
    extraDevOrigin = null,
  } = {}
) {
  const safePreviewPort =
    Number.isInteger(Number(previewPort)) && Number(previewPort) > 0
      ? Number(previewPort)
      : 4173;
  const safeApiPort =
    Number.isInteger(Number(apiPort)) && Number(apiPort) > 0 ? Number(apiPort) : 5000;

  const baseSources = [
    "'self'",
    "https://accounts.google.com/gsi/",
    `http://localhost:${safeApiPort}`,
    `http://127.0.0.1:${safeApiPort}`,
  ];

  for (const rawIp of Array.isArray(lanIps) ? lanIps : []) {
    if (!isPrivateLanIpv4(rawIp)) continue;
    baseSources.push(
      `http://${rawIp}:${safeApiPort}`,
      `http://${rawIp}:${safePreviewPort}`
    );
  }

  const extraOrigins = [];
  if (extraHttpsOrigin) extraOrigins.push(extraHttpsOrigin);
  const validExtraDev = extractDevLocalOrigin(extraDevOrigin);
  if (validExtraDev) extraOrigins.push(validExtraDev);

  return [
    "default-src 'self'",
    "script-src 'self' https://accounts.google.com/gsi/client",
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style",
    "img-src 'self'",
    "font-src 'self' https://fonts.gstatic.com",
    buildConnectSrcDirective(baseSources, extraOrigins),
    "frame-src https://accounts.google.com/gsi/",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

/**
 * When Vite builds with an HTTPS VITE_API_URL (separate backend origin),
 * inject that exact origin into dist/_headers connect-src without mutating
 * source files or using wildcards.
 */
function injectApiOriginIntoDistHeaders(extraHttpsOrigin) {
  let outDir = path.resolve(import.meta.dirname, "dist");
  return {
    name: "claimit-sec05-dist-headers",
    apply: "build",
    configResolved(resolvedConfig) {
      outDir = path.resolve(resolvedConfig.root, resolvedConfig.build.outDir);
    },
    closeBundle() {
      if (!extraHttpsOrigin) return;
      const distHeadersPath = path.join(outDir, "_headers");
      if (!fs.existsSync(distHeadersPath)) return;
      const raw = fs.readFileSync(distHeadersPath, "utf8");
      const updated = raw.replace(
        /(connect-src\s+'self'\s+https:\/\/accounts\.google\.com\/gsi\/)([^;\r\n]*)/,
        (_match, prefix) => `${prefix} ${extraHttpsOrigin}`
      );
      fs.writeFileSync(distHeadersPath, updated, "utf8");
    },
  };
}

function applyPerRequestLanCsp(req, res, buildPolicyFn, defaultPort) {
  const reqHost = parsePrivateLanHostHeader(req.headers?.host, defaultPort);
  if (!reqHost) return;

  const dynamicCsp = buildPolicyFn(reqHost);
  const origSetHeader = res.setHeader.bind(res);
  res.setHeader = function patchedSetHeader(name, value) {
    if (typeof name === "string" && name.toLowerCase() === "content-security-policy") {
      return origSetHeader(name, dynamicCsp);
    }
    return origSetHeader(name, value);
  };
  origSetHeader("Content-Security-Policy", dynamicCsp);
}

/**
 * Ensures Vite dev & preview servers allow the exact private RFC1918 LAN IP
 * from the incoming Host header (plus detected host LAN IPs) in connect-src
 * without adding wildcards or altering production builds.
 */
function lanDevAndPreviewCspPlugin({
  detectedLanIps = [],
  apiPort = 5000,
  extraHttpsOrigin = null,
  extraDevOrigin = null,
} = {}) {
  return {
    name: "claimit-sec05-lan-dev-csp",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        applyPerRequestLanCsp(
          req,
          res,
          (reqHost) =>
            buildDevCsp({
              lanIps: [...new Set([...detectedLanIps, reqHost.ip])].sort(),
              devPort: reqHost.port,
              apiPort,
              extraDevOrigin,
            }),
          server.config.server.port || 5173
        );
        next();
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        applyPerRequestLanCsp(
          req,
          res,
          (reqHost) =>
            buildPreviewCsp(extraHttpsOrigin, {
              lanIps: [...new Set([...detectedLanIps, reqHost.ip])].sort(),
              previewPort: reqHost.port,
              apiPort,
              extraDevOrigin,
            }),
          server.config.preview.port || 4173
        );
        next();
      });
    },
  };
}

function parseDevAllowedHosts(rawValue) {
  if (typeof rawValue !== "string" || !rawValue.trim()) {
    return [];
  }
  return rawValue
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter((host) => host && host !== "*" && !/[/?#@\s]/.test(host));
}

export {
  isPrivateLanIpv4,
  collectPrivateLanIps,
  extractStrictHttpsOrigin,
  extractDevLocalOrigin,
  parsePrivateLanHostHeader,
  buildConnectSrcDirective,
  buildDevCsp,
  buildPreviewCsp,
  parseDevAllowedHosts,
};

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "VITE_");
  const rawApiUrl = env.VITE_API_URL || process.env.VITE_API_URL;
  const extraHttpsOrigin = extractStrictHttpsOrigin(rawApiUrl);
  const extraDevOrigin = extractDevLocalOrigin(rawApiUrl);
  const detectedLanIps = collectPrivateLanIps();
  const devAllowedHosts = parseDevAllowedHosts(
    env.VITE_DEV_ALLOWED_HOSTS || process.env.VITE_DEV_ALLOWED_HOSTS
  );
  const resolvedDevCsp =
    buildDevCsp({
      lanIps: detectedLanIps,
      devPort: 5173,
      apiPort: 5000,
      extraDevOrigin,
    }) || DEV_CSP;

  return {
    plugins: [
      react(),
      lanDevAndPreviewCspPlugin({
        detectedLanIps,
        apiPort: 5000,
        extraHttpsOrigin,
        extraDevOrigin,
      }),
      injectApiOriginIntoDistHeaders(extraHttpsOrigin),
    ],
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "./src"),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes("node_modules")) return undefined;
            if (id.includes("lucide-react")) return "icons-vendor";
            if (id.includes("react-router-dom") || id.includes("react-dom") || /[/\\]react[/\\]/.test(id)) {
              return "react-vendor";
            }
            return undefined;
          },
        },
      },
    },
    server: {
      host: true,
      port: 5173,
      allowedHosts: devAllowedHosts,
      headers: {
        ...COMMON_SECURITY_HEADERS,
        "Content-Security-Policy": resolvedDevCsp,
      },
    },
    preview: {
      headers: {
        ...COMMON_SECURITY_HEADERS,
        "Content-Security-Policy": buildPreviewCsp(extraHttpsOrigin),
      },
    },
  };
});
