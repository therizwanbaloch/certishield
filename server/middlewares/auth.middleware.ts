import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { User } from '../models/index.ts';

// Ephemeral fallback signing key when JWT_SECRET is not set in environment
const EPHEMERAL_JWT_SECRET = crypto.randomBytes(32).toString('hex');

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

export function signAuthToken(user: AuthUserContext): string {
  return jwt.sign(
    {
      sub: user.userId,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId,
      tokenVersion: user.tokenVersion,
    },
    getJwtSecret(),
    { expiresIn: '12h' }
  );
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Authentication token missing.' });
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
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}
