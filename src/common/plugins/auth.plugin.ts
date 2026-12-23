import { jwt } from '@elysiajs/jwt';
import { Elysia } from 'elysia';
import { ForbiddenError, UnauthorizedError } from '@/common/errors/app-error';
import { env } from '@/config/env';
import type {
  EmployeePermission,
  EmployeeRole,
  PermissionAction,
  PermissionModule,
  UserRole,
} from '@/db/schema';
import { rolesService } from '@/modules/roles/roles.service';

export interface AuthUser {
  sub: string;
  email: string;
  username: string;
  name: string;
  role: EmployeeRole;
  location: string;
  permissions: EmployeePermission[];
}

export const jwtPlugin = new Elysia({ name: 'jwt-plugin' })
  .use(
    jwt({
      name: 'jwt',
      secret: env.JWT_SECRET,
      exp: env.JWT_EXPIRES_IN,
    }),
  )
  .use(
    jwt({
      name: 'refreshJwt',
      secret: env.JWT_REFRESH_SECRET,
      exp: env.JWT_REFRESH_EXPIRES_IN,
    }),
  );

export const authPlugin = new Elysia({ name: 'auth-plugin' })
  .use(jwtPlugin)
  .derive({ as: 'scoped' }, async ({ jwt, headers }) => {
    const authHeader = headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return {
        currentUser: null as AuthUser | null,
        user: null as AuthUser | null,
      };
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return {
        currentUser: null as AuthUser | null,
        user: null as AuthUser | null,
      };
    }

    const payload = await jwt.verify(token);
    if (
      !payload ||
      typeof payload.sub !== 'string' ||
      typeof payload.name !== 'string' ||
      typeof payload.role !== 'string'
    ) {
      return {
        currentUser: null as AuthUser | null,
        user: null as AuthUser | null,
      };
    }

    const permissions = Array.isArray(payload.permissions)
      ? (payload.permissions.filter((p): p is EmployeePermission => typeof p === 'string'))
      : [];

    const authUser: AuthUser = {
      sub: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      username: typeof payload.username === 'string' ? payload.username : '',
      name: payload.name,
      role: payload.role.toLowerCase() as EmployeeRole,
      location: typeof payload.location === 'string' ? payload.location : 'Phnom Penh',
      permissions,
    };

    return {
      currentUser: authUser,
      user: authUser,
    };
  });

export function requireAuth(currentUser: AuthUser | null): AuthUser {
  if (!currentUser) {
    throw new UnauthorizedError('Authentication token is missing or invalid');
  }
  return currentUser;
}

export function requireRole(
  currentUser: AuthUser | null,
  allowedRoles: Array<EmployeeRole | UserRole>,
): AuthUser {
  const user = requireAuth(currentUser);
  const normalizedAllowed = allowedRoles.map((r) => r.toLowerCase());
  if (!normalizedAllowed.includes(user.role.toLowerCase())) {
    throw new ForbiddenError(`Requires one of the following roles: ${allowedRoles.join(', ')}`);
  }
  return user;
}

export function requirePermission(
  currentUser: AuthUser | null,
  permission: EmployeePermission,
): AuthUser {
  const user = requireAuth(currentUser);
  if (user.role === 'admin') {
    return user;
  }
  if (!user.permissions.includes(permission)) {
    throw new ForbiddenError(`Missing required permission: ${permission}`);
  }
  return user;
}

export async function requireDynamicPermission(
  currentUser: AuthUser | null,
  module: PermissionModule,
  action: PermissionAction,
): Promise<AuthUser> {
  const user = requireAuth(currentUser);
  if (user.role === 'admin') {
    return user;
  }
  const allowed = await rolesService.hasPermission(user.role, module, action);
  if (!allowed) {
    throw new ForbiddenError(`Missing required permission: ${module}:${action}`);
  }
  return user;
}
