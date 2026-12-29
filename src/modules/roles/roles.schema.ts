import { t } from 'elysia';

export const employeeRoleSchema = t.Union([
  t.Literal('admin'),
  t.Literal('cashier'),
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

export const sellerMenuItemIdSchema = t.Union([
  t.Literal('dashboard'),
  t.Literal('sales'),
  t.Literal('invoices'),
  t.Literal('customers'),
  t.Literal('items'),
  t.Literal('categories'),
  t.Literal('units'),
  t.Literal('suppliers'),
  t.Literal('receiving'),
  t.Literal('reports'),
  t.Literal('employees'),
  t.Literal('auditLogs'),
]);

export const sellerMenuItemConfigSchema = t.Object({
  id: sellerMenuItemIdSchema,
  visible: t.Boolean(),
  order: t.Integer({ minimum: 0 }),
  isDefault: t.Optional(t.Boolean()),
});

export const updateSellerMenuBodySchema = t.Object({
  items: t.Array(sellerMenuItemConfigSchema, { minItems: 1 }),
  defaultItemId: t.Optional(sellerMenuItemIdSchema),
});
