import { Elysia } from 'elysia';
import { UnauthorizedError } from '@/common/errors/app-error';
import { authPlugin, requireAuth, requireRole } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import { auditLogsService, buildAuditContext } from '@/modules/audit-logs/audit-logs.service';
import { rolesService } from '@/modules/roles/roles.service';
import {
  loginBodySchema,
  logoutBodySchema,
  refreshBodySchema,
  registerBodySchema,
  updateMeBodySchema,
} from './auth.schema';
import { type AuthEmployeeProfile, authService } from './auth.service';

function buildJwtClaims(user: AuthEmployeeProfile) {
  return {
    sub: user.id,
    email: user.email ?? '',
    username: user.username,
    name: user.name,
    role: user.role,
    location: user.location,
    permissions: user.permissions,
  };
}

export const authController = new Elysia({
  prefix: '/auth',
  tags: ['Auth'],
})
  .use(authPlugin)
  .post(
    '/register',
    async ({ body, currentUser, set }) => {
      const requestedRole = body.role ?? 'cashier';
      if (requestedRole !== 'cashier') {
        requireRole(currentUser, ['admin']);
      }

      const employee = await authService.register({
        name: body.name,
        email: body.email,
        password: body.password,
        username: body.username,
        role: requestedRole,
        location: body.location,
      });

      set.status = 201;
      return {
        message: 'User registered successfully',
        data: {
          id: employee.id,
          name: employee.name,
          email: employee.email,
          role: employee.role,
        },
      };
    },
    {
      body: registerBodySchema,
      detail: {
        summary: 'Register a new user/employee account',
        description:
          'Creates a new employee account with a bcrypt-hashed password. Defaults to `cashier`; creating elevated roles requires an admin Bearer token.',
        security: [],
        responses: {
          201: jsonResponse('Account created', {
            message: 'User registered successfully',
            data: {
              id: '550e8400-e29b-41d4-a716-446655440000',
              name: 'សុខ ដារ៉ា (Sok Dara)',
              email: 'staff@pos.local',
              role: 'cashier',
            },
          }),
          409: errorResponses[409],
        },
      },
    },
  )
  .post(
    '/login',
    async ({ body, jwt, refreshJwt, request }) => {
      let employee: AuthEmployeeProfile;
      try {
        employee = await authService.login(body);
      } catch (err) {
        await auditLogsService.record({
          ...buildAuditContext(request),
          action: 'auth.login_failed',
          entityType: 'auth',
          entityId: body.email.toLowerCase(),
          summary: `Failed login attempt for ${body.email.toLowerCase()}`,
          after: { email: body.email.toLowerCase() },
        });
        throw err;
      }

      const claims = buildJwtClaims(employee);

      const [accessToken, refreshToken, rolePermissions] = await Promise.all([
        jwt.sign(claims),
        refreshJwt.sign({ sub: employee.id, type: 'refresh', jti: crypto.randomUUID() }),
        rolesService.getRoleMatrix(employee.role),
      ]);

      await authService.saveRefreshToken(employee.id, refreshToken);

      await auditLogsService.record({
        ...buildAuditContext(request, { sub: employee.id, name: employee.name }),
        action: 'auth.login',
        entityType: 'auth',
        entityId: employee.id,
        summary: `${employee.name} logged in`,
        after: { role: employee.role, location: employee.location },
      });

      return {
        accessToken,
        refreshToken,
        user: {
          id: employee.id,
          name: employee.name,
          username: employee.username,
          email: employee.email,
          role: employee.role,
          location: employee.location,
          avatarUrl: employee.avatarUrl,
          permissions: employee.permissions,
          rolePermissions,
        },
      };
    },
    {
      body: loginBodySchema,
      detail: {
        summary: 'Authenticate and receive access & refresh tokens',
        description:
          'Verifies email/password and ensures `active === true`. Returns a JWT `accessToken`, a persisted `refreshToken`, and the employee profile with permissions.',
        security: [],
        responses: {
          200: jsonResponse('Login successful', {
            accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
            refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
            user: {
              id: '550e8400-e29b-41d4-a716-446655440000',
              name: 'System Admin',
              username: 'admin',
              email: 'admin@pos.local',
              role: 'admin',
              location: 'Phnom Penh',
              permissions: [
                'sales',
                'items',
                'customers',
                'suppliers',
                'receiving',
                'reports',
                'employees',
              ],
            },
          }),
          401: errorResponses[401],
        },
      },
    },
  )
  .post(
    '/refresh',
    async ({ body, jwt, refreshJwt }) => {
      const payload = await refreshJwt.verify(body.refreshToken);
      if (!payload || typeof payload.sub !== 'string') {
        throw new UnauthorizedError('Invalid refresh token');
      }

      const employee = await authService.verifyAndConsumeRefreshToken(body.refreshToken);
      const claims = buildJwtClaims(employee);

      const [accessToken, refreshToken] = await Promise.all([
        jwt.sign(claims),
        refreshJwt.sign({ sub: employee.id, type: 'refresh', jti: crypto.randomUUID() }),
      ]);

      await authService.saveRefreshToken(employee.id, refreshToken);

      return {
        accessToken,
        refreshToken,
      };
    },
    {
      body: refreshBodySchema,
      detail: {
        summary: 'Refresh access token using a valid refresh token',
        description: 'Validates and rotates the refresh token, returning a new token pair.',
        security: [],
        responses: {
          200: jsonResponse('Tokens rotated', {
            accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
            refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
          }),
          401: errorResponses[401],
        },
      },
    },
  )
  .post(
    '/logout',
    async ({ body, currentUser, request }) => {
      const auth = requireAuth(currentUser);
      await authService.revokeRefreshTokens(auth.sub, body?.refreshToken);
      await auditLogsService.record({
        ...buildAuditContext(request, auth),
        action: 'auth.logout',
        entityType: 'auth',
        entityId: auth.sub,
        summary: `${auth.name} logged out`,
      });
      return { message: 'Logged out' };
    },
    {
      body: logoutBodySchema,
      detail: {
        summary: 'Logout and invalidate refresh token(s)',
        description:
          'Revokes the specified refresh token (or all active refresh tokens for the authenticated employee).',
        responses: {
          200: jsonResponse('Logged out', { message: 'Logged out' }),
          401: errorResponses[401],
        },
      },
    },
  )
  .get(
    '/me',
    async ({ currentUser }) => {
      const auth = requireAuth(currentUser);
      const [employee, rolePermissions] = await Promise.all([
        authService.getById(auth.sub),
        rolesService.getRoleMatrix(auth.role),
      ]);
      return {
        id: employee.id,
        personId: employee.personId,
        name: employee.name,
        username: employee.username,
        email: employee.email,
        phoneNumber: employee.phoneNumber,
        role: employee.role,
        location: employee.location,
        avatarUrl: employee.avatarUrl,
        brandName: employee.brandName,
        brandSubtitle: employee.brandSubtitle,
        brandLogoUrl: employee.brandLogoUrl,
        active: employee.active,
        permissions: employee.permissions,
        rolePermissions,
      };
    },
    {
      detail: {
        summary: 'Get current authenticated employee profile & permissions',
        responses: {
          200: jsonResponse('Authenticated employee profile', {
            id: '550e8400-e29b-41d4-a716-446655440000',
            personId: 1,
            name: 'System Admin',
            username: 'admin',
            email: 'admin@pos.local',
            phoneNumber: '012 888 001',
            role: 'admin',
            location: 'Phnom Penh',
            brandName: 'POS System',
            brandSubtitle: 'SMALL Operation',
            brandLogoUrl: null,
            active: true,
            permissions: [
              'sales',
              'items',
              'customers',
              'suppliers',
              'receiving',
              'reports',
              'employees',
            ],
          }),
          401: errorResponses[401],
        },
      },
    },
  )
  .patch(
    '/me',
    async ({ body, currentUser, request }) => {
      const auth = requireAuth(currentUser);
      const updated = await authService.updateMe(auth.sub, body);

      await auditLogsService.record({
        ...buildAuditContext(request, auth),
        action: 'auth.profile_updated',
        entityType: 'employee',
        entityId: updated.id,
        summary: `${updated.name} updated their profile/branding`,
        after: {
          name: updated.name,
          brandName: updated.brandName,
          brandSubtitle: updated.brandSubtitle,
          brandLogoUrl: updated.brandLogoUrl,
        },
      });

      return updated;
    },
    {
      body: updateMeBodySchema,
      detail: {
        summary: 'Update current authenticated employee profile & custom sidebar branding',
        responses: {
          200: jsonResponse('Updated employee profile', {
            id: '550e8400-e29b-41d4-a716-446655440000',
            name: 'Ek Ran',
            brandName: 'Ek Ran Shop',
            brandSubtitle: 'Phnom Penh Branch',
            brandLogoUrl: '/uploads/logo.png',
          }),
          401: errorResponses[401],
          409: errorResponses[409],
        },
      },
    },
  );
