const express = require("express");
const cors = require("cors");
const indexRoutes = require("./routes/index.routes");
const {
  configureTrustProxy,
  parseTrustProxyConfig,
} = require("./config/proxy.config");

const app = express();
app.disable("x-powered-by");
configureTrustProxy(app);

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  // Express req.secure respects X-Forwarded-Proto ONLY when trust proxy trusts the socket peer
  if (req.secure) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

function normalizeOrigin(origin) {
  return String(origin || "").trim().replace(/\/+$/, "");
}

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

app.use(express.json());

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Welcome to the API",
  });
});

app.use("/api", indexRoutes);

app.use((err, req, res, next) => {
  if (err && err.statusCode === 403 && /CORS/i.test(err.message)) {
    return res.status(403).json({
      success: false,
      message: "Cross-origin request blocked by server policy.",
    });
  }
  if (
    err &&
    (err.type === "entity.parse.failed" ||
      (err instanceof SyntaxError && err.status === 400 && "body" in err))
  ) {
    return res.status(400).json({
      success: false,
      code: "INVALID_JSON",
      message: "Invalid JSON request body.",
    });
  }
  return next(err);
});

module.exports = app;
module.exports._internal = {
  normalizeOrigin,
  buildAllowedOrigins,
  isOriginAllowed,
  configureTrustProxy,
  parseTrustProxyConfig,
};
