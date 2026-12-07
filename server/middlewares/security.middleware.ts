import type { Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { isDatabaseConnected } from '../config/database.ts';
import type { AuthenticatedRequest } from './auth.middleware.ts';

export function requireDbConnected(_req: Request, res: Response, next: NextFunction): void {
  if (!isDatabaseConnected()) {
    res.status(503).json({
      error: 'Service temporarily unavailable while the credential registry reconnects.',
      code: 'DB_UNAVAILABLE',
    });
    return;
  }
  next();
}

export const authRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication requests. Please wait a moment and try again.' },
});

export const verifyRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many verification requests. Please slow down and try again.' },
});

export const otpRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many OTP requests from this network. Please wait before trying again.' },
});

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  next();
}

export function verifySameOriginOnMutations(req: Request, res: Response, next: NextFunction): void {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    next();
    return;
  }
  const originHeader = req.headers.origin;
  if (!originHeader) {
    next();
    return;
  }
  try {
    const originHost = new URL(originHeader).host;
    const expectedHost = (req.headers['x-forwarded-host'] as string) || req.get('host') || '';
    if (expectedHost && originHost !== expectedHost) {
      res.status(403).json({ error: 'Cross-origin state-changing request rejected.' });
      return;
    }
  } catch {
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }
  next();
}

export function safeHandler(
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      console.error('[CertiShield API Error]', err instanceof Error ? err.message : 'Unknown error');
      if (!res.headersSent) {
        res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
      }
    });
  };
}
