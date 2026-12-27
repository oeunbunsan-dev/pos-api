import { t } from 'elysia';

export const employeeRoleSchema = t.Union(
  [t.Literal('admin'), t.Literal('cashier')],
  { description: 'Employee role (Developer = admin, Seller = cashier)', examples: ['cashier'] },
);

export const employeePermissionSchema = t.Union([
  t.Literal('sales'),
  t.Literal('items'),
  t.Literal('customers'),
  t.Literal('suppliers'),
  t.Literal('receiving'),
  t.Literal('reports'),
  t.Literal('employees'),
]);

export const createEmployeeSchema = t.Object({
  name: t.String({
    minLength: 1,
    maxLength: 150,
    description: 'Employee full name',
    examples: ['ចាន់ ស្រីពៅ (Chan Sreypov)'],
  }),
  username: t.String({
    minLength: 2,
    maxLength: 80,
    description: 'Unique lowercase username',
    examples: ['sreypov2'],
  }),
  email: t.Optional(
    t.Nullable(
      t.String({
        format: 'email',
        maxLength: 255,
        description: 'Unique email address',
        examples: ['sreypov2@pos.local'],
      }),
    ),
  ),
  phoneNumber: t.Optional(
    t.Nullable(t.String({ maxLength: 32, description: 'Phone number', examples: ['015 777 009'] })),
  ),
  password: t.String({
    minLength: 6,
    maxLength: 128,
    description: 'Initial account password',
    examples: ['Staff123!'],
  }),
  role: employeeRoleSchema,
  location: t.Optional(
    t.String({ minLength: 1, maxLength: 120, description: 'Branch location', examples: ['Phnom Penh'] }),
  ),
  avatarUrl: t.Optional(
    t.Nullable(t.String({ maxLength: 1000, description: 'Optional profile avatar image URL' })),
  ),
  brandName: t.Optional(
    t.Nullable(t.String({ maxLength: 150, description: 'Custom sidebar store/brand name' })),
  ),
  brandSubtitle: t.Optional(
    t.Nullable(t.String({ maxLength: 150, description: 'Custom sidebar store/brand subtitle' })),
  ),
  brandLogoUrl: t.Optional(
    t.Nullable(t.String({ maxLength: 1000, description: 'Custom sidebar store/brand logo URL' })),
  ),
  active: t.Optional(t.Boolean({ description: 'Whether the account can sign in', examples: [true] })),
  permissions: t.Optional(
    t.Array(employeePermissionSchema, {
      description: 'Module permissions (defaults to role presets if omitted)',
      examples: [['sales', 'customers']],
    }),
  ),
});

export const updateEmployeeSchema = t.Object({
  name: t.Optional(t.String({ minLength: 1, maxLength: 150 })),
  username: t.Optional(t.String({ minLength: 2, maxLength: 80 })),
  email: t.Optional(t.Nullable(t.String({ format: 'email', maxLength: 255 }))),
  phoneNumber: t.Optional(t.Nullable(t.String({ maxLength: 32 }))),
  password: t.Optional(t.String({ minLength: 6, maxLength: 128 })),
  role: t.Optional(employeeRoleSchema),
  location: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
  avatarUrl: t.Optional(t.Nullable(t.String({ maxLength: 1000 }))),
  brandName: t.Optional(t.Nullable(t.String({ maxLength: 150 }))),
  brandSubtitle: t.Optional(t.Nullable(t.String({ maxLength: 150 }))),
  brandLogoUrl: t.Optional(t.Nullable(t.String({ maxLength: 1000 }))),
  active: t.Optional(t.Boolean()),
  permissions: t.Optional(t.Array(employeePermissionSchema)),
});

export const updateEmployeeStatusSchema = t.Object({
  active: t.Boolean({ description: 'Set account active/inactive', examples: [true] }),
});

export const listEmployeesQuerySchema = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1, description: 'Page number (default: 1)', examples: [1] })),
  limit: t.Optional(
    t.Numeric({ minimum: 1, maximum: 100, description: 'Items per page (default: 8)', examples: [8] }),
  ),
  search: t.Optional(t.String({ maxLength: 150, description: 'Search by name, username, email, phone, or personId' })),
  role: t.Optional(employeeRoleSchema),
});

export const employeeIdParamSchema = t.Object({
  id: t.String({ format: 'uuid', description: 'Employee UUID' }),
});

export const bulkDeleteEmployeesSchema = t.Object({
  ids: t.Array(t.String({ format: 'uuid' }), {
    minItems: 1,
    description: 'Array of employee UUIDs to delete',
  }),
});
