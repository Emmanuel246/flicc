const config = require("../config");

const ipBuckets = new Map(); // key -> { count, resetAt }

function rateLimiter({ maxRequests = 60, windowMs = 60000, keyPrefix = "rate" }) {
  return (req, res, next) => {
    const adminToken = req.headers["x-demo-admin"];
    const isAdmin = config.DEMO_MODE && adminToken === config.DEMO_ADMIN_TOKEN;

    if (isAdmin) {
      return next();
    }

    const ip = req.ip || req.connection.remoteAddress || "127.0.0.1";
    const bucketKey = `${keyPrefix}:${ip}`;
    const now = Date.now();

    let bucket = ipBuckets.get(bucketKey);
    if (!bucket || now > bucket.resetAt) {
      bucket = { count: 1, resetAt: now + windowMs };
      ipBuckets.set(bucketKey, bucket);
      return next();
    }

    bucket.count += 1;
    if (bucket.count > maxRequests) {
      return res.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: `Too many requests. Limit is ${maxRequests} per minute.`
        }
      });
    }

    next();
  };
}

function requireAdmin(req, res, next) {
  const adminToken = req.headers["x-demo-admin"];
  if (!config.DEMO_MODE || adminToken !== config.DEMO_ADMIN_TOKEN) {
    return res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Admin authentication required via x-demo-admin header."
      }
    });
  }
  next();
}

module.exports = {
  rateLimiter,
  requireAdmin
};
