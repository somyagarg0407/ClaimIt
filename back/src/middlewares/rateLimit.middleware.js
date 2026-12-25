const net = require("net");

const DEFAULT_CLEANUP_BATCH_SIZE = 32;
const DEFAULT_MAX_BUCKETS = 5000;

function extractMappedIpv4FromCanonicalV6(canonicalV6) {
  const parts = String(canonicalV6 || "").split(":");
  // RFC 5952 canonical IPv4-mapped IPv6 (::ffff:0:0/96) is always ["", "", "ffff", hiHex, loHex]
  if (
    parts.length !== 5 ||
    parts[0] !== "" ||
    parts[1] !== "" ||
    parts[2] !== "ffff" ||
    !/^[0-9a-f]{1,4}$/.test(parts[3]) ||
    !/^[0-9a-f]{1,4}$/.test(parts[4])
  ) {
    return null;
  }

  const hi = Number.parseInt(parts[3], 16);
  const lo = Number.parseInt(parts[4], 16);
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

function normalizeIpAddress(rawIp) {
  if (typeof rawIp !== "string") return "";
  const candidate = rawIp.trim();
  if (!candidate) return "";

  const version = net.isIP(candidate);
  if (version === 0) {
    return "";
  }

  if (version === 6) {
    try {
      const canonicalV6 = new URL(`http://[${candidate}]`).hostname
        .slice(1, -1)
        .toLowerCase();
      return extractMappedIpv4FromCanonicalV6(canonicalV6) || canonicalV6;
    } catch {
      return candidate.toLowerCase();
    }
  }

  return candidate;
}

/**
 * Resolves a validated, canonical client IP for rate limiting.
 * Uses Express's trust-proxy-aware `req.ip` when it is a valid IP address,
 * and falls back to the socket peer address if `req.ip` is missing or malformed.
 */
function resolveClientIp(req) {
  const trustedIp = normalizeIpAddress(req?.ip);
  if (trustedIp) {
    return trustedIp;
  }

  const socketIp = normalizeIpAddress(
    req?.socket?.remoteAddress || req?.connection?.remoteAddress
  );
  return socketIp || "unknown";
}

function parsePositiveInt(value, fallback) {
  if (typeof value !== "number" && typeof value !== "string") {
    return fallback;
  }
  if (typeof value === "string" && value.trim() === "") {
    return fallback;
  }
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : fallback;
}

/**
 * Groups genuine IPv6 addresses to their /64 prefix for rate-limit bucketing
 * so an attacker rotating SLAAC interface IDs cannot bypass per-IP limits (N-10).
 */
function resolveRateLimitIpKey(req) {
  const ip = resolveClientIp(req);
  if (net.isIP(ip) === 6) {
    // Expand canonical v6 via URL to take first 4 hextets (/64)
    const parts = ip.split(":");
    if (parts.length >= 4 && !ip.includes("::")) {
      return `${parts.slice(0, 4).join(":")}::/64`;
    }
    const [head = "", tail = ""] = ip.split("::");
    const headParts = head ? head.split(":") : [];
    const tailParts = tail ? tail.split(":") : [];
    const missing = Math.max(0, 8 - headParts.length - tailParts.length);
    const full = [...headParts, ...Array(missing).fill("0"), ...tailParts];
    return `${full.slice(0, 4).map((h) => h.padStart(1, "0")).join(":")}::/64`;
  }
  return ip;
}

function defaultKeyGenerator(req) {
  return req.user?._id
    ? `user:${String(req.user._id)}`
    : `ip:${resolveRateLimitIpKey(req)}`;
}

function createRateLimiter({
  windowMs,
  maxRequests,
  defaultWindowMs = 60 * 1000,
  defaultMaxRequests = 12,
  maxEntries = process.env.RATE_LIMIT_MAX_BUCKETS || DEFAULT_MAX_BUCKETS,
  cleanupBatchSize = DEFAULT_CLEANUP_BATCH_SIZE,
  message = "You have reached the temporary AI request limit. Please wait a moment and try again.",
  code = "RATE_LIMITED",
  keyGenerator = defaultKeyGenerator,
} = {}) {
  const safeDefaultWindowMs = parsePositiveInt(defaultWindowMs, 60 * 1000);
  const safeDefaultMax = parsePositiveInt(defaultMaxRequests, 12);
  const hasExplicitWindow = arguments[0] && Object.prototype.hasOwnProperty.call(arguments[0], "windowMs");
  const hasExplicitMax = arguments[0] && Object.prototype.hasOwnProperty.call(arguments[0], "maxRequests");
  const safeWindowMs = parsePositiveInt(
    hasExplicitWindow ? windowMs : process.env.AI_RATE_LIMIT_WINDOW_MS,
    safeDefaultWindowMs
  );
  const safeMaxRequests = parsePositiveInt(
    hasExplicitMax ? maxRequests : process.env.AI_RATE_LIMIT_MAX,
    safeDefaultMax
  );
  const safeMaxEntries = parsePositiveInt(maxEntries, DEFAULT_MAX_BUCKETS);
  const safeBatchSize = parsePositiveInt(cleanupBatchSize, DEFAULT_CLEANUP_BATCH_SIZE);
  const buckets = new Map();

  // Bounded O(1)-amortized head cleanup: since all active entries share safeWindowMs
  // and expired replacements are re-inserted at the Map tail, stale entries sit at the head.
  function cleanupExpired(now, budget = safeBatchSize) {
    let removed = 0;
    for (const [key, entry] of buckets.entries()) {
      if (removed >= budget) break;
      if (entry.resetAt <= now) {
        buckets.delete(key);
        removed += 1;
      } else {
        break;
      }
    }
    return removed;
  }

  function middleware(req, res, next) {
    const now = Date.now();
    cleanupExpired(now, safeBatchSize);

    let key = String(keyGenerator(req) || defaultKeyGenerator(req));

    // Bound total Map growth even during unique-email/IP floods without evicting active keys
    if (!buckets.has(key) && buckets.size >= safeMaxEntries) {
      cleanupExpired(now, safeBatchSize * 2);
      if (buckets.size >= safeMaxEntries) {
        key = "__overflow__";
      }
    }

    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      if (entry) {
        // Re-insert at the tail so Map insertion order stays monotonic with resetAt
        buckets.delete(key);
      }
      if (
        !buckets.has(key) &&
        buckets.size >= Math.max(1, safeMaxEntries - 1) &&
        safeMaxEntries > 1 &&
        key !== "__overflow__"
      ) {
        // Reserve the final slot for the shared __overflow__ guard bucket
        if (buckets.size >= safeMaxEntries || !buckets.has("__overflow__")) {
          if (buckets.size >= safeMaxEntries - 1) {
            key = "__overflow__";
            entry = buckets.get(key);
          }
        }
      }

      if (!entry || entry.resetAt <= now) {
        if (entry) buckets.delete(key);
        entry = { count: 0, resetAt: now + safeWindowMs };
      }
    }

    entry.count += 1;
    buckets.set(key, entry);

    const remaining = Math.max(0, safeMaxRequests - entry.count);
    res.setHeader("X-RateLimit-Limit", String(safeMaxRequests));
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    res.setHeader("X-RateLimit-Reset", String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > safeMaxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((entry.resetAt - now) / 1000)
      );
      res.setHeader("Retry-After", String(retryAfterSeconds));
      return res.status(429).json({
        success: false,
        code,
        message,
        retryAfterSeconds,
      });
    }

    return next();
  }

  middleware._resetForTesting = () => {
    buckets.clear();
  };

  middleware._getConfig = () => ({
    windowMs: safeWindowMs,
    maxRequests: safeMaxRequests,
    maxEntries: safeMaxEntries,
    cleanupBatchSize: safeBatchSize,
  });

  middleware._getStatsForTesting = () => ({
    size: buckets.size,
    maxEntries: safeMaxEntries,
    keys: [...buckets.keys()],
  });

  return middleware;
}

module.exports = {
  createRateLimiter,
  parsePositiveInt,
  defaultKeyGenerator,
  normalizeIpAddress,
  resolveClientIp,
};
