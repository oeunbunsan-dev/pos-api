import { Elysia } from 'elysia';
import { authPlugin, requireAuth, requireRole } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import { auditLogsService, buildAuditContext } from '@/modules/audit-logs/audit-logs.service';
import { roleParamsSchema, updateRolePermissionsBodySchema } from './roles.schema';
import { rolesService } from './roles.service';

export const rolesController = new Elysia({
  prefix: '/roles',
  tags: ['Roles'],
})
  .use(authPlugin)
  .get(
    '/my-permissions',
    async ({ currentUser }) => {
      const auth = requireAuth(currentUser);
      const matrix = await rolesService.getRoleMatrix(auth.role);
      return {
        data: {
          role: auth.role,
          isSystemAdmin: auth.role === 'admin',
          permissions: matrix,
        },
      };
    },
    {
      detail: {
        summary: 'Get live CRUD permissions for the authenticated user role',
        description:
          'Returns the current dynamic CRUD permission matrix for the authenticated employee role.',
        responses: {
          200: jsonResponse('Current user role permissions', {
            data: {
              role: 'manager',
              isSystemAdmin: false,
              permissions: {
                dashboard: { canCreate: false, canView: true, canEdit: false, canDelete: false },
                sales: { canCreate: true, canView: true, canEdit: true, canDelete: false },
              },
            },
          }),
          401: errorResponses[401],
        },
      },
    },
  )
  .get(
    '/',
    async ({ currentUser }) => {
      requireRole(currentUser, ['admin']);
      const data = await rolesService.listRoles();
      return { data };
    },
    {
      detail: {
        summary: 'List all roles with user counts and CRUD permission matrices (Super Admin only)',
        description:
          'Returns every role, the number of employee accounts assigned to each role, and each role CRUD permission matrix across all POS modules.',
        responses: {
          200: jsonResponse('Roles and permission matrices', {
            data: {
              modules: ['dashboard', 'sales', 'customers', 'items'],
              roles: [
                {
                  role: 'admin',
                  userCount: 1,
                  isSystemAdmin: true,
                  permissions: [
                    {
                      module: 'dashboard',
                      canCreate: true,
                      canView: true,
                      canEdit: true,
                      canDelete: true,
                    },
                  ],
                },
              ],
            },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .get(
    '/:role/permissions',
    async ({ params, currentUser }) => {
      requireRole(currentUser, ['admin']);
      const data = await rolesService.getRolePermissions(params.role);
      return { data };
    },
    {
      params: roleParamsSchema,
      detail: {
        summary: 'Get CRUD permission matrix for a specific role (Super Admin only)',
        responses: {
          200: jsonResponse('Role permission matrix', {
            data: {
              role: 'manager',
              isSystemAdmin: false,
              permissions: [
                {
                  module: 'dashboard',
                  canCreate: false,
                  canView: true,
                  canEdit: false,
                  canDelete: false,
                },
              ],
            },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .put(
    '/:role/permissions',
    async ({ params, body, currentUser, request }) => {
      const actor = requireRole(currentUser, ['admin']);
      const result = await rolesService.updateRolePermissions(params.role, body.permissions);

      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'roles.permissions_updated',
        entityType: 'role',
        entityId: params.role,
        summary: `Updated CRUD permissions for role "${params.role}"`,
        before: { permissions: result.before },
        after: { permissions: result.after },
      });

      return {
        message: 'Role permissions updated successfully',
        data: {
          role: result.role,
          isSystemAdmin: false,
          permissions: result.after,
        },
      };
    },
    {
      params: roleParamsSchema,
      body: updateRolePermissionsBodySchema,
      detail: {
        summary: 'Update CRUD permission matrix for a role (Super Admin only)',
        description:
          'Persists dynamic Create/View/Edit/Delete permissions per module for the specified role and invalidates the runtime permission cache immediately.',
        responses: {
          200: jsonResponse('Role permissions updated', {
            message: 'Role permissions updated successfully',
            data: {
              role: 'manager',
              isSystemAdmin: false,
              permissions: [],
            },
          }),
          400: errorResponses[400],
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  );
