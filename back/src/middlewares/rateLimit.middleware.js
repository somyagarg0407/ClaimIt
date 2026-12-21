function createRateLimiter({
  windowMs = Number(process.env.AI_RATE_LIMIT_WINDOW_MS || 60 * 1000),
  maxRequests = Number(process.env.AI_RATE_LIMIT_MAX || 12),
  message = "You have reached the temporary AI request limit. Please wait a moment and try again.",
} = {}) {
  const buckets = new Map();

  function cleanup(now) {
    if (buckets.size <= 500) return;
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }

  function middleware(req, res, next) {
    const now = Date.now();
    cleanup(now);

    const key = req.user?._id
      ? `user:${String(req.user._id)}`
      : `ip:${req.ip || req.socket?.remoteAddress || "unknown"}`;

    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
    }

    entry.count += 1;
    buckets.set(key, entry);

    const remaining = Math.max(0, maxRequests - entry.count);
    res.setHeader("X-RateLimit-Limit", String(maxRequests));
    res.setHeader("X-RateLimit-Remaining", String(remaining));

    if (entry.count > maxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((entry.resetAt - now) / 1000)
      );
      res.setHeader("Retry-After", String(retryAfterSeconds));
      return res.status(429).json({
        success: false,
        code: "RATE_LIMITED",
        message,
        retryAfterSeconds,
      });
    }

    return next();
  }

  middleware._resetForTesting = () => {
    buckets.clear();
  };

  return middleware;
}

module.exports = {
  createRateLimiter,
};
