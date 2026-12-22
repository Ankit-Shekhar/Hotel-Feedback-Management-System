import { ApiError } from "../utils/ApiErrors.js";

// In-process request limiter keyed by Express's trusted client IP.
export const createRateLimiter = (options = {}) => {
    const {
        windowMs = 15 * 60 * 1000, // 15 minutes
        maxRequests = 100,
        message = "Too many login requests from this IP. Please try again later."
    } = options;

    const requestStore = new Map();
    let lastCleanupAt = 0;

    return (req, res, next) => {
        try {
            const clientIP = req.ip || req.socket.remoteAddress || req.connection.remoteAddress || "unknown";
            const now = Date.now();

            // Expired IP records are pruned periodically to keep the in-memory store bounded.
            if (now - lastCleanupAt >= 60_000) {
                for (const [ip, record] of requestStore) {
                    if (now >= record.resetTime) requestStore.delete(ip);
                }
                lastCleanupAt = now;
            }

            let record = requestStore.get(clientIP);
            if (!record || now >= record.resetTime) {
                record = {
                    count: 1,
                    resetTime: now + windowMs
                };
                requestStore.set(clientIP, record);
            } else {
                record.count += 1;
            }

            if (record.count > maxRequests) {
                const retryAfterSeconds = Math.max(1, Math.ceil((record.resetTime - now) / 1000));
                res.setHeader("Retry-After", retryAfterSeconds);
                throw new ApiError(429, message);
            }

            const remaining = maxRequests - record.count;
            res.setHeader("X-RateLimit-Limit", maxRequests);
            res.setHeader("X-RateLimit-Remaining", Math.max(0, remaining));
            res.setHeader("X-RateLimit-Reset", new Date(record.resetTime).toISOString());

            next();
        } catch (error) {
            next(error);
        }
    };
};

// Applied only to login endpoints; account registration and ordinary API calls are not limited here.
export const loginRateLimiter = createRateLimiter({
    maxRequests: 100,
    windowMs: 15 * 60 * 1000
});
