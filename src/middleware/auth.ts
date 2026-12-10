import type { NextFunction, Request, Response } from 'express';
import { ApiError } from './error';
import { verifyAccessToken } from '../utils/jwt';
import type { Role } from '../models/User';
import { permissionsFor, roleHas, type Permission } from '../config/permissions';

export interface AuthenticatedUser {
  id: string;
  role: Role;
  permissions: string[];
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthenticatedUser;
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    next(new ApiError(401, 'Missing or malformed Authorization header'));
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  try {
    const payload = verifyAccessToken(token);
    req.user = {
      id: payload.sub,
      role: payload.role,
      permissions: payload.permissions ?? permissionsFor(payload.role),
    };
    next();
  } catch {
    next(new ApiError(401, 'Invalid or expired access token'));
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new ApiError(401, 'Authentication required'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new ApiError(403, 'You do not have access to this resource'));
      return;
    }
    next();
  };
}

/** One named ability: what the role allows, plus anything granted to this person. */
export function can(user: AuthenticatedUser | undefined, permission: Permission): boolean {
  if (!user) return false;
  if (roleHas(user.role, permission)) return true;
  return user.permissions.includes(permission);
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new ApiError(401, 'Authentication required'));
      return;
    }
    if (!can(req.user, permission)) {
      next(new ApiError(403, `You do not have the ${permission} permission`));
      return;
    }
    next();
  };
}
