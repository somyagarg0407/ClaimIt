const proxyaddr = require("proxy-addr");

const TRUSTED_PRESETS = new Set(["loopback", "linklocal", "uniquelocal"]);
const MAX_TRUSTED_PROXY_HOPS = 10;

/**
 * Parses and strictly validates the Express `trust proxy` configuration.
 * Defaults fail-closed to `false` when unset so direct untrusted connections
 * cannot spoof forwarded IP headers.
 *
 * Allowed values:
 * - undefined / null / "" / "false" / "off" / "none" / false -> false
 * - Comma-separated Express proxy presets ("loopback", "linklocal", "uniquelocal"),
 *   IP addresses, or CIDR subnets (wildcard /0 ranges rejected)
 * - Explicit positive integer hop count (1..10) ONLY when confirmed by hosting infra
 */
function parseTrustProxyConfig(rawValue) {
  if (rawValue === undefined || rawValue === null || rawValue === false) {
    return false;
  }

  if (typeof rawValue === "boolean") {
    throw new Error(
      "Invalid TRUST_PROXY configuration: boolean 'true' is disallowed because it trusts arbitrary X-Forwarded-For headers."
    );
  }

  if (typeof rawValue === "number") {
    if (!Number.isInteger(rawValue) || rawValue < 1 || rawValue > MAX_TRUSTED_PROXY_HOPS) {
      throw new Error(
        `Invalid TRUST_PROXY hop count (${rawValue}). Use false, a proxy IP/CIDR list, or an integer between 1 and ${MAX_TRUSTED_PROXY_HOPS}.`
      );
    }
    return rawValue;
  }

  if (typeof rawValue !== "string") {
    throw new Error("Invalid TRUST_PROXY configuration: expected string, integer hop count, or false.");
  }

  const trimmed = rawValue.trim();
  if (!trimmed) {
    return false;
  }

  const lower = trimmed.toLowerCase();
  if (lower === "false" || lower === "off" || lower === "none") {
    return false;
  }

  if (lower === "true" || lower === "*" || lower === "all" || lower === "yes" || lower === "on") {
    throw new Error(
      `Invalid TRUST_PROXY value "${trimmed}": blanket proxy trust is insecure because clients can spoof X-Forwarded-For.`
    );
  }

  // Numeric strings: require strict integer hop count in [1..MAX_TRUSTED_PROXY_HOPS]
  if (/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) {
    const hops = Number(trimmed);
    if (!Number.isInteger(hops) || hops < 1 || hops > MAX_TRUSTED_PROXY_HOPS) {
      throw new Error(
        `Invalid TRUST_PROXY hop count "${trimmed}". Must be an integer between 1 and ${MAX_TRUSTED_PROXY_HOPS}, or use false/IP/CIDR.`
      );
    }
    return hops;
  }

  const entries = trimmed.split(",").map((part) => part.trim());
  if (entries.some((entry) => entry.length === 0)) {
    throw new Error(`Invalid TRUST_PROXY list "${trimmed}": empty entry detected.`);
  }

  for (const entry of entries) {
    const entryLower = entry.toLowerCase();
    if (TRUSTED_PRESETS.has(entryLower)) {
      continue;
    }

    if (/\/0$/.test(entry)) {
      throw new Error(
        `Invalid TRUST_PROXY range "${entry}": wildcard /0 subnets are disallowed.`
      );
    }

    try {
      proxyaddr.compile([entry]);
    } catch (err) {
      throw new Error(`Invalid TRUST_PROXY entry "${entry}": ${err.message}`);
    }
  }

  return entries.map((entry) => {
    const entryLower = entry.toLowerCase();
    return TRUSTED_PRESETS.has(entryLower) ? entryLower : entry;
  });
}

function configureTrustProxy(app, rawValue = process.env.TRUST_PROXY) {
  const setting = parseTrustProxyConfig(rawValue);
  app.set("trust proxy", setting);
  return setting;
}

module.exports = {
  TRUSTED_PRESETS,
  MAX_TRUSTED_PROXY_HOPS,
  parseTrustProxyConfig,
  configureTrustProxy,
};
