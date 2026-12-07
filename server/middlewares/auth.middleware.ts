import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { User } from '../models/index.ts';

// Ephemeral fallback signing key when JWT_SECRET is not set in environment
const EPHEMERAL_JWT_SECRET = crypto.randomBytes(32).toString('hex');

export const ADMIN_COOKIE_NAME = 'certishield_admin_session';
export const ORG_COOKIE_NAME = 'certishield_org_session';
export const LEGACY_COOKIE_NAME = 'certishield_session';

export type PortalScope = 'admin' | 'organization';

export function getJwtSecret(): string {
  return process.env.JWT_SECRET?.trim() || EPHEMERAL_JWT_SECRET;
}

export interface AuthUserContext {
  userId: string;
  email: string;
  fullName: string;
  role: 'System Administrator' | 'Organization Administrator' | 'Certificate Operator';
  organizationId: string | null;
  tokenVersion: number;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUserContext;
}

export function getSessionDuration(role: AuthUserContext['role']): {
  expiresIn: '30m' | '7d';
  maxAgeSeconds: number;
} {
  if (role === 'System Administrator') {
    return { expiresIn: '30m', maxAgeSeconds: 30 * 60 };
  }
  return { expiresIn: '7d', maxAgeSeconds: 7 * 24 * 60 * 60 };
}

export function getCookieNameForRole(role: AuthUserContext['role']): string {
  return role === 'System Administrator' ? ADMIN_COOKIE_NAME : ORG_COOKIE_NAME;
}

export function signAuthToken(user: AuthUserContext): string {
  const { expiresIn } = getSessionDuration(user.role);
  return jwt.sign(
    {
      sub: user.userId,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId,
      tokenVersion: user.tokenVersion,
    },
    getJwtSecret(),
    { expiresIn }
  );
}

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string') {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return req.secure || req.protocol === 'https';
}

function buildCookieString(name: string, value: string, maxAgeSeconds: number, secure: boolean): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function setAuthSessionCookie(
  req: Request,
  res: Response,
  token: string,
  role: AuthUserContext['role']
): void {
  const { maxAgeSeconds } = getSessionDuration(role);
  const secure = isHttpsRequest(req);
  const cookieName = getCookieNameForRole(role);
  // Set portal-specific cookie AND expire any old shared legacy cookie so portals never collide
  res.setHeader('Set-Cookie', [
    buildCookieString(cookieName, token, maxAgeSeconds, secure),
    buildCookieString(LEGACY_COOKIE_NAME, '', 0, secure),
  ]);
}

export function clearAuthSessionCookie(
  req: Request,
  res: Response,
  scope: 'admin' | 'organization' | 'all' = 'all'
): void {
  const secure = isHttpsRequest(req);
  const cookiesToClear: string[] = [buildCookieString(LEGACY_COOKIE_NAME, '', 0, secure)];
  if (scope === 'admin' || scope === 'all') {
    cookiesToClear.push(buildCookieString(ADMIN_COOKIE_NAME, '', 0, secure));
  }
  if (scope === 'organization' || scope === 'all') {
    cookiesToClear.push(buildCookieString(ORG_COOKIE_NAME, '', 0, secure));
  }
  res.setHeader('Set-Cookie', cookiesToClear);
}

function parseCookieValue(cookieHeader: string | undefined, name: string): string {
  if (!cookieHeader) return '';
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(pair.slice(idx + 1).trim());
      } catch {
        return pair.slice(idx + 1).trim();
      }
    }
  }
  return '';
}

function detectRequestPortalScope(req: Request): PortalScope | null {
  const url = (req.originalUrl || req.url || '').toLowerCase();
  if (url.startsWith('/api/admin') || req.query?.portal === 'admin') {
    return 'admin';
  }
  if (url.startsWith('/api/org') || req.query?.portal === 'organization') {
    return 'organization';
  }
  return null;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const portalScope = detectRequestPortalScope(req);

    let token = '';
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (portalScope === 'admin') {
      token = parseCookieValue(req.headers.cookie, ADMIN_COOKIE_NAME);
    } else if (portalScope === 'organization') {
      token = parseCookieValue(req.headers.cookie, ORG_COOKIE_NAME);
    } else {
      token =
        parseCookieValue(req.headers.cookie, ORG_COOKIE_NAME) ||
        parseCookieValue(req.headers.cookie, ADMIN_COOKIE_NAME) ||
        parseCookieValue(req.headers.cookie, LEGACY_COOKIE_NAME);
    }

    if (!token) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }

    const decoded = jwt.verify(token, getJwtSecret()) as {
      sub: string;
      tokenVersion: number;
    };

    const user = await User.findById(decoded.sub).lean();
    if (!user || !user.isActive) {
      res.status(401).json({ error: 'Account is inactive or no longer exists.' });
      return;
    }

    if (user.tokenVersion !== decoded.tokenVersion) {
      res.status(401).json({ error: 'Session has been signed out. Please sign in again.' });
      return;
    }

    req.authUser = {
      userId: String(user._id),
      email: user.email,
      fullName: user.fullName,
      role: user.role as AuthUserContext['role'],
      organizationId: user.organizationId ? String(user.organizationId) : null,
      tokenVersion: user.tokenVersion,
    };

    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

export function requireRole(...roles: AuthUserContext['role'][]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({
        error: `You do not have permission to perform this action (signed in as ${req.authUser.role}; requires ${roles.join(' or ')}).`,
      });
      return;
    }
    next();
  };
}
