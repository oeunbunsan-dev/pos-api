import { t } from 'elysia';

export const employeeRoleSchema = t.Union([
  t.Literal('admin'),
  t.Literal('manager'),
  t.Literal('cashier'),
  t.Literal('inventory'),
]);

export const permissionModuleSchema = t.Union([
  t.Literal('dashboard'),
  t.Literal('sales'),
  t.Literal('customers'),
  t.Literal('items'),
  t.Literal('suppliers'),
  t.Literal('receiving'),
  t.Literal('reports'),
  t.Literal('employees'),
  t.Literal('settings'),
  t.Literal('audit_logs'),
  t.Literal('roles'),
]);

export const roleParamsSchema = t.Object({
  role: employeeRoleSchema,
});

export const rolePermissionItemSchema = t.Object({
  module: permissionModuleSchema,
  canCreate: t.Boolean(),
  canView: t.Boolean(),
  canEdit: t.Boolean(),
  canDelete: t.Boolean(),
});

export const updateRolePermissionsBodySchema = t.Object({
  permissions: t.Array(rolePermissionItemSchema, { minItems: 1 }),
});
