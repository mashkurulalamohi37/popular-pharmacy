import rateLimit from 'express-rate-limit';

/**
 * Sign-in rate limits: per IP + workspace code + email (tenant-aware brute-force protection).
 * Active in all environments; higher caps in development.
 */
const isProd = process.env.NODE_ENV === 'production';

export const signInRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 8 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  validate: { xForwardedForHeader: false, trustProxy: false },
  message: 'Too many sign-in attempts. Please try again later.',
  keyGenerator: (req) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const workspace = String(req.body?.companyCode || req.body?.workspaceCode || '')
      .trim()
      .toUpperCase();
    const email = String(req.body?.email || '')
      .trim()
      .toLowerCase();
    return `signin:${ip}:${workspace}:${email}`;
  },
});
