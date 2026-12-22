const net = require("net");

const DEFAULT_CLEANUP_BATCH_SIZE = 32;
const DEFAULT_MAX_BUCKETS = 5000;

function normalizeIpAddress(rawIp) {
  if (typeof rawIp !== "string") return "";
  let candidate = rawIp.trim();
  if (!candidate) return "";

  // Canonicalize IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 -> 127.0.0.1)
  if (/^::ffff:/i.test(candidate)) {
    const mappedV4 = candidate.slice(7);
    if (net.isIPv4(mappedV4)) {
      candidate = mappedV4;
    }
  }

  const version = net.isIP(candidate);
  if (version === 0) {
    return "";
  }
  if (version === 6) {
    try {
      const parsed = new URL(`http://[${candidate}]`).hostname;
      return parsed.slice(1, -1).toLowerCase();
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

function defaultKeyGenerator(req) {
  return req.user?._id
    ? `user:${String(req.user._id)}`
    : `ip:${resolveClientIp(req)}`;
}

function createRateLimiter({
  windowMs = process.env.AI_RATE_LIMIT_WINDOW_MS || 60 * 1000,
  maxRequests = process.env.AI_RATE_LIMIT_MAX || 12,
  maxEntries = process.env.RATE_LIMIT_MAX_BUCKETS || DEFAULT_MAX_BUCKETS,
  cleanupBatchSize = DEFAULT_CLEANUP_BATCH_SIZE,
  message = "You have reached the temporary AI request limit. Please wait a moment and try again.",
  code = "RATE_LIMITED",
  keyGenerator = defaultKeyGenerator,
} = {}) {
  const safeWindowMs = parsePositiveInt(windowMs, 60 * 1000);
  const safeMaxRequests = parsePositiveInt(maxRequests, 12);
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
