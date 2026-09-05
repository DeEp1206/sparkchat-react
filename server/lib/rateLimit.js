// Simple in-memory sliding-window rate limiter. Production note: this only
// works correctly on a single Node process — behind a load balancer with
// multiple instances, swap for a shared store (Redis) using the same `key`
// scheme; call sites wouldn't need to change.

const buckets = new Map();
const WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000);
const MAX_REQUESTS = Number(process.env.RATE_LIMIT_MAX_REQUESTS || 30);

export function rateLimit(key, opts = {}) {
  const windowMs = opts.windowMs ?? WINDOW_MS;
  const max = opts.max ?? MAX_REQUESTS;
  const now = Date.now();

  const existing = buckets.get(key);
  if (!existing || now - existing.windowStart > windowMs) {
    buckets.set(key, { count: 1, windowStart: now });
    return { allowed: true };
  }
  if (existing.count >= max) {
    return { allowed: false };
  }
  existing.count += 1;
  return { allowed: true };
}

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (now - bucket.windowStart > WINDOW_MS * 4) buckets.delete(key);
  }
}, WINDOW_MS * 4).unref?.();

export function clientKey(req, extra = "") {
  const fwd = req.headers["x-forwarded-for"];
  const ip = (fwd ? fwd.split(",")[0] : req.socket?.remoteAddress) || "unknown";
  return `${ip}:${extra}`;
}

/** Express middleware factory. */
export function rateLimitMiddleware(extra, opts) {
  return (req, res, next) => {
    const result = rateLimit(clientKey(req, extra), opts);
    if (!result.allowed) return res.status(429).json({ error: "Too many requests, please slow down." });
    next();
  };
}
