import { Elysia } from 'elysia';
import { authPlugin, requireAuth, requireRole } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import { auditLogsService, buildAuditContext } from '@/modules/audit-logs/audit-logs.service';
import {
  roleParamsSchema,
  updateRolePermissionsBodySchema,
  updateSellerMenuBodySchema,
} from './roles.schema';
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
              role: 'cashier',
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
              role: 'cashier',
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
              role: 'cashier',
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
  )
  .get(
    '/seller-menu',
    async ({ currentUser }) => {
      requireAuth(currentUser);
      const data = await rolesService.getSellerMenuConfig();
      return { data };
    },
    {
      detail: {
        summary: 'Get configured sidebar menu visibility and order for Seller role',
        responses: {
          200: jsonResponse('Seller menu configuration', {
            data: {
              items: [
                { id: 'dashboard', visible: true, order: 0 },
                { id: 'sales', visible: true, order: 1 },
              ],
            },
          }),
          401: errorResponses[401],
        },
      },
    },
  )
  .put(
    '/seller-menu',
    async ({ body, currentUser, request }) => {
      const actor = requireRole(currentUser, ['admin']);
      const result = await rolesService.updateSellerMenuConfig(
        body.items,
        body.defaultItemId,
      );

      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'roles.seller_menu_updated',
        entityType: 'role',
        entityId: 'cashier',
        summary: `Updated Seller sidebar menu (active route: ${result.defaultItemId})`,
        before: { items: result.before },
        after: { items: result.after, defaultItemId: result.defaultItemId },
      });

      return {
        message: 'Seller menu configuration updated successfully',
        data: {
          items: result.after,
          defaultItemId: result.defaultItemId,
        },
      };
    },
    {
      body: updateSellerMenuBodySchema,
      detail: {
        summary: 'Assign and rearrange sidebar menu items for Seller role (Developer only)',
        responses: {
          200: jsonResponse('Seller menu configuration updated', {
            message: 'Seller menu configuration updated successfully',
            data: {
              items: [
                { id: 'sales', visible: true, order: 0 },
                { id: 'dashboard', visible: true, order: 1 },
              ],
            },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  );
