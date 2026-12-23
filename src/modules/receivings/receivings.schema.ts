import { t } from 'elysia';

export const receivingModeSchema = t.Union([t.Literal('receive'), t.Literal('return')], {
  description: 'Stock operation mode: receive (stock-in) or return (supplier return)',
  examples: ['receive'],
});

export const receivingPaymentTypeSchema = t.Union(
  [t.Literal('cash'), t.Literal('bank'), t.Literal('credit')],
  {
    description: 'Payment type (credit adjusts supplier balance)',
    examples: ['bank'],
  },
);

export const createReceivingSchema = t.Object({
  mode: receivingModeSchema,
  supplierId: t.String({ format: 'uuid', description: 'Supplier UUID' }),
  poNumber: t.Optional(
    t.String({
      minLength: 1,
      maxLength: 64,
      description: 'Optional PO/Return number (auto-generated as PO-YYYY-XXXX or RET-YYYY-XXXX if omitted)',
      examples: ['PO-2026-0412'],
    }),
  ),
  location: t.Optional(
    t.String({ minLength: 1, maxLength: 120, description: 'Receiving branch location', examples: ['Phnom Penh'] }),
  ),
  paymentType: receivingPaymentTypeSchema,
  notes: t.Optional(
    t.Nullable(t.String({ maxLength: 1000, description: 'Optional receiving notes', examples: ['Monthly restock'] })),
  ),
  lines: t.Array(
    t.Object({
      itemId: t.Optional(
        t.Nullable(t.String({ format: 'uuid', description: 'Existing Item UUID (omit when providing newItem)' })),
      ),
      itemUnitId: t.Optional(
        t.Nullable(
          t.String({
            format: 'uuid',
            description: 'Optional packaging unit UUID (defaults to the item base unit if omitted)',
          }),
        ),
      ),
      sourceLineNo: t.Optional(
        t.Nullable(
          t.String({
            maxLength: 32,
            description: 'Optional supplier invoice line number (e.g. "29") for audit cross-reference',
          }),
        ),
      ),
      supplierSku: t.Optional(
        t.Nullable(
          t.String({
            maxLength: 128,
            description: 'Optional supplier SKU/code (saved into supplier_item_codes alias table)',
          }),
        ),
      ),
      supplierItemName: t.Optional(
        t.Nullable(
          t.String({
            maxLength: 255,
            description: 'Optional supplier description (saved into supplier_item_codes alias table)',
          }),
        ),
      ),
      newItem: t.Optional(
        t.Object({
          name: t.String({ minLength: 1, maxLength: 255 }),
          upc: t.Optional(t.Nullable(t.String({ maxLength: 64 }))),
          categoryFullPath: t.Optional(t.String({ minLength: 1, maxLength: 255 })),
          baseUnit: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
          sellingPrice: t.Optional(t.Number({ minimum: 0 })),
          needsReview: t.Optional(t.Boolean()),
          notes: t.Optional(t.Nullable(t.String({ maxLength: 1000 }))),
          autoGenerateUpc: t.Optional(t.Boolean()),
        }),
      ),
      unitCost: t.Number({
        minimum: 0,
        description: 'Purchase cost per selected unit in USD (e.g. cost per box or per bottle)',
        examples: [12.5],
      }),
      quantity: t.Integer({
        minimum: 1,
        description: 'Quantity received or returned in the selected unit',
        examples: [10],
      }),
    }),
    { minItems: 1, description: 'Receiving line items' },
  ),
});

export const listReceivingsQuerySchema = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1, description: 'Page number (default: 1)', examples: [1] })),
  limit: t.Optional(
    t.Numeric({ minimum: 1, maximum: 100, description: 'Items per page (default: 20)', examples: [20] }),
  ),
  mode: t.Optional(receivingModeSchema),
  supplierId: t.Optional(t.String({ format: 'uuid', description: 'Filter by supplier UUID' })),
});

export const receivingIdParamSchema = t.Object({
  id: t.String({ format: 'uuid', description: 'Receiving record UUID' }),
});
