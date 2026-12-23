import { t } from 'elysia';

export const createSupplierSchema = t.Object({
  companyName: t.String({
    minLength: 1,
    maxLength: 200,
    description: 'Supplier company name (supports Khmer & English UTF-8)',
    examples: ['ក្រុមហ៊ុន អង្គរ ប៊ីយូធី (Angkor Beauty Supply)'],
  }),
  contactName: t.Optional(
    t.Nullable(t.String({ maxLength: 150, description: 'Primary contact person', examples: ['ហេង សុផល'] })),
  ),
  email: t.Optional(
    t.Nullable(t.String({ maxLength: 255, description: 'Contact email', examples: ['orders@angkorbeauty.kh'] })),
  ),
  phoneNumber: t.Optional(
    t.Nullable(t.String({ maxLength: 32, description: 'Phone number', examples: ['023 880 111'] })),
  ),
  accountNumber: t.Optional(
    t.Nullable(t.String({ maxLength: 64, description: 'Supplier account code', examples: ['SUP-1005'] })),
  ),
  location: t.Optional(
    t.String({
      minLength: 1,
      maxLength: 120,
      description: 'Location (Phnom Penh, Siem Reap, Battambang, Sihanoukville, Thailand, Vietnam)',
      examples: ['Phnom Penh'],
    }),
  ),
  address: t.Optional(
    t.Nullable(t.String({ maxLength: 500, description: 'Full address', examples: ['Russian Blvd, Sen Sok'] })),
  ),
  balance: t.Optional(t.Number({ description: 'Current payable balance in USD', examples: [0] })),
});

export const updateSupplierSchema = t.Partial(createSupplierSchema);

export const listSuppliersQuerySchema = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1, description: 'Page number (default: 1)', examples: [1] })),
  limit: t.Optional(
    t.Numeric({ minimum: 1, maximum: 100, description: 'Items per page (default: 8)', examples: [8] }),
  ),
  search: t.Optional(
    t.String({
      maxLength: 150,
      description: 'Search by companyName, contactName, email, phoneNumber, accountNumber, or personId',
    }),
  ),
  location: t.Optional(t.String({ maxLength: 120, description: 'Filter by location' })),
});

export const supplierIdParamSchema = t.Object({
  id: t.String({ format: 'uuid', description: 'Supplier UUID' }),
});

export const bulkDeleteSuppliersSchema = t.Object({
  ids: t.Array(t.String({ format: 'uuid' }), {
    minItems: 1,
    description: 'Array of supplier UUIDs to delete',
  }),
});

export const supplierHistoryQuerySchema = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1, description: 'Page number (default: 1)', examples: [1] })),
  limit: t.Optional(
    t.Numeric({ minimum: 1, maximum: 100, description: 'Items per page (default: 10)', examples: [10] }),
  ),
  mode: t.Optional(
    t.Union([t.Literal('receive'), t.Literal('return')], {
      description: 'Filter by receiving mode (receive or return)',
    }),
  ),
});

export const priceComparisonQuerySchema = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1, description: 'Page number (default: 1)', examples: [1] })),
  limit: t.Optional(
    t.Numeric({ minimum: 1, maximum: 100, description: 'Items per page (default: 20)', examples: [20] }),
  ),
  search: t.Optional(
    t.String({
      maxLength: 150,
      description: 'Search by item name, UPC, or category',
    }),
  ),
  supplierId: t.Optional(
    t.String({ format: 'uuid', description: 'Filter to items supplied by this supplier' }),
  ),
  onlyMultiSupplier: t.Optional(
    t.Union([t.Boolean(), t.String()], {
      description: 'Only include items supplied by 2 or more suppliers',
    }),
  ),
});
