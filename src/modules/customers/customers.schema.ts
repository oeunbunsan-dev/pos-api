import { t } from 'elysia';

export const createCustomerSchema = t.Object({
  name: t.String({
    minLength: 1,
    maxLength: 180,
    description: 'Customer name (supports Khmer & English UTF-8)',
    examples: ['សុខ សំណាង (Sok Samnang)'],
  }),
  phoneNumber: t.Optional(
    t.Nullable(
      t.String({
        maxLength: 32,
        description: 'Phone number',
        examples: ['012 345 678'],
      }),
    ),
  ),
  address1: t.Optional(
    t.Nullable(
      t.String({
        maxLength: 500,
        description: 'Street address',
        examples: ['St. 271, Toul Tom Poung, Chamkarmon'],
      }),
    ),
  ),
  location: t.Optional(
    t.String({
      minLength: 1,
      maxLength: 120,
      description: 'City or province',
      examples: ['Phnom Penh'],
    }),
  ),
  avatarUrl: t.Optional(
    t.Nullable(
      t.String({
        maxLength: 1000,
        description: 'Optional profile image URL',
      }),
    ),
  ),
  email: t.Optional(t.Nullable(t.String({ maxLength: 255, description: 'Optional email' }))),
  phone: t.Optional(t.Nullable(t.String({ maxLength: 32, description: 'Alias for phoneNumber' }))),
  address: t.Optional(t.Nullable(t.String({ maxLength: 500, description: 'Alias for address1' }))),
});

export const updateCustomerSchema = t.Partial(createCustomerSchema);

export const listCustomersQuerySchema = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1, description: 'Page number (default: 1)', examples: [1] })),
  limit: t.Optional(
    t.Numeric({ minimum: 1, maximum: 100, description: 'Items per page (default: 9)', examples: [9] }),
  ),
  search: t.Optional(
    t.String({
      maxLength: 150,
      description: 'Search by name, phoneNumber, address1, or personId',
    }),
  ),
  location: t.Optional(
    t.String({
      maxLength: 120,
      description: 'Filter by location (e.g. Phnom Penh, Siem Reap, Battambang, Sihanoukville)',
    }),
  ),
});

export const customerIdParamSchema = t.Object({
  id: t.String({ format: 'uuid', description: 'Customer UUID' }),
});

export const bulkDeleteCustomersSchema = t.Object({
  ids: t.Array(t.String({ format: 'uuid' }), {
    minItems: 1,
    description: 'Array of customer UUIDs to delete',
  }),
});

export const recordCustomerRepaymentSchema = t.Object({
  amount: t.Number({
    minimum: 0.01,
    description: 'Repayment amount in USD',
    examples: [50],
  }),
  paymentMethod: t.Optional(
    t.Union([t.Literal('cash'), t.Literal('khqr'), t.Literal('card')], {
      description: 'Payment method for repayment',
      examples: ['cash'],
    }),
  ),
  note: t.Optional(
    t.String({
      maxLength: 500,
      description: 'Optional note or receipt reference',
      examples: ['ABA transfer'],
    }),
  ),
});

export const customerPurchaseHistoryQuerySchema = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1, description: 'Page number (default: 1)', examples: [1] })),
  limit: t.Optional(
    t.Numeric({
      minimum: 1,
      maximum: 100,
      description: 'Sales per page (default: 20)',
      examples: [20],
    }),
  ),
  status: t.Optional(
    t.Union([t.Literal('completed'), t.Literal('refunded')], {
      description: 'Optional filter by sale status',
    }),
  ),
});
