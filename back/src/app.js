const express = require("express");
const cors = require("cors");
const indexRoutes = require("./routes/index.routes");
const {
  configureTrustProxy,
  parseTrustProxyConfig,
} = require("./config/proxy.config");
const { normalizeOrigin } = require("./config/env.config");
const {
  securityHeadersMiddleware,
} = require("./config/securityHeaders.config");
const {
  requestIdMiddleware,
  notFoundHandler,
  errorHandler,
} = require("./middlewares/errorHandler.middleware");
const compressionMiddleware = require("./middlewares/compression.middleware");

const app = express();
app.disable("x-powered-by");
configureTrustProxy(app);

app.use(requestIdMiddleware);
app.use(securityHeadersMiddleware);

function buildAllowedOrigins() {
  const configured = [
    process.env.CLIENT_URL,
    ...(process.env.ALLOWED_ORIGINS || "").split(","),
  ]
    .map(normalizeOrigin)
    .filter(Boolean);

  if (process.env.NODE_ENV !== "production") {
    configured.push(
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "http://localhost:4173",
      "http://127.0.0.1:4173"
    );
  }

  return new Set(configured);
}

const PRIVATE_LAN_ORIGIN_RE =
  /^http:\/\/(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})(?::(?:5173|4173))?$/i;

function isOriginAllowed(origin, allowedOrigins = buildAllowedOrigins()) {
  if (!origin) return true;
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  if (allowedOrigins.has(normalized)) return true;

  // In local development, allow phones on the same private LAN Wi-Fi
  // accessing Vite dev/preview servers without opening production CORS.
  if (process.env.NODE_ENV !== "production" && PRIVATE_LAN_ORIGIN_RE.test(normalized)) {
    return true;
  }

  return false;
}

const corsOptions = {
  origin(origin, callback) {
    const allowed = buildAllowedOrigins();
    if (isOriginAllowed(origin, allowed)) {
      return callback(null, true);
    }
    const err = new Error(`Origin ${origin} is not allowed by CORS policy.`);
    err.statusCode = 403;
    return callback(err);
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true,
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.use(compressionMiddleware);

// Enforce tighter route-specific body limits before the global 100kb JSON parser (N-06)
app.use("/api/contact", express.json({ limit: "16kb" }));
app.use("/api/ai/scheme-discovery", express.json({ limit: "16kb" }));
app.use("/api/ai/eligibility-explanation", express.json({ limit: "16kb" }));
app.use("/api/ai/chat", express.json({ limit: "16kb" }));
app.use("/api/ai/conversations", express.json({ limit: "8kb" }));

app.use(express.json());

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Welcome to the API",
  });
});

app.use("/api", indexRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
module.exports._internal = {
  normalizeOrigin,
  buildAllowedOrigins,
  isOriginAllowed,
  configureTrustProxy,
  parseTrustProxyConfig,
};
