import { t } from 'elysia';

export const salePaymentMethodSchema = t.Union(
  [t.Literal('cash'), t.Literal('khqr'), t.Literal('card')],
  { description: 'Payment method', examples: ['cash'] },
);

export const saleStatusSchema = t.Union([t.Literal('completed'), t.Literal('refunded')], {
  description: 'Sale status',
  examples: ['completed'],
});

export const createSaleSchema = t.Object({
  customerId: t.Optional(
    t.Nullable(
      t.String({
        format: 'uuid',
        description: 'Optional customer UUID (null or omitted = Walk-in Customer)',
      }),
    ),
  ),
  heldSaleId: t.Optional(
    t.Nullable(
      t.String({
        format: 'uuid',
        description: 'Optional held sale UUID to remove atomically when checkout completes',
      }),
    ),
  ),
  paymentMethod: salePaymentMethodSchema,
  discountPercent: t.Optional(
    t.Number({ minimum: 0, maximum: 100, description: 'Discount percentage (0-100)', examples: [0] }),
  ),
  paid: t.Number({ minimum: 0, description: 'Amount paid in USD', examples: [50] }),
  lines: t.Array(
    t.Object({
      itemId: t.String({ format: 'uuid', description: 'Item UUID' }),
      itemUnitId: t.Optional(
        t.Nullable(
          t.String({
            format: 'uuid',
            description: 'Optional packaging unit UUID (defaults to the item base unit if omitted)',
          }),
        ),
      ),
      quantity: t.Integer({
        minimum: 1,
        description: 'Quantity sold in the selected unit (e.g. 2 boxes or 3 bottles)',
        examples: [2],
      }),
      discountType: t.Optional(
        t.Union([t.Literal('percent'), t.Literal('amount')], {
          description: 'Per-line discount type: percentage or fixed USD amount',
          examples: ['percent'],
        }),
      ),
      discountValue: t.Optional(
        t.Number({
          minimum: 0,
          description: 'Per-line discount value (% 0-100, or fixed USD amount off the line)',
          examples: [0],
        }),
      ),
    }),
    { minItems: 1, description: 'Line items to purchase' },
  ),
});

export const listSalesQuerySchema = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1, description: 'Page number (default: 1)', examples: [1] })),
  limit: t.Optional(
    t.Numeric({ minimum: 1, maximum: 100, description: 'Items per page (default: 20)', examples: [20] }),
  ),
  search: t.Optional(t.String({ maxLength: 120, description: 'Search by invoiceNo or customer name' })),
  status: t.Optional(saleStatusSchema),
  debtStatus: t.Optional(
    t.Union([t.Literal('in_debt'), t.Literal('paid')], {
      description: 'Filter by remaining debt status (in_debt = remainingDebt > 0, paid = remainingDebt <= 0)',
    }),
  ),
  paymentMethod: t.Optional(salePaymentMethodSchema),
  from: t.Optional(t.String({ description: 'Start ISO date filter (inclusive)' })),
  to: t.Optional(t.String({ description: 'End ISO date filter (inclusive)' })),
});

export const saleIdParamSchema = t.Object({
  id: t.String({ format: 'uuid', description: 'Sale UUID' }),
});

export const createHeldSaleSchema = t.Object({
  customerId: t.Optional(
    t.Nullable(
      t.String({
        format: 'uuid',
        description: 'Optional customer UUID (null or omitted = Walk-in Customer)',
      }),
    ),
  ),
  note: t.Optional(
    t.Nullable(
      t.String({
        maxLength: 255,
        description: 'Optional cashier note or label (e.g. customer name or table)',
      }),
    ),
  ),
  discountPercent: t.Optional(
    t.Number({
      minimum: 0,
      maximum: 100,
      description: 'Order-level discount percentage (0-100)',
      examples: [0],
    }),
  ),
  lines: t.Array(
    t.Object({
      itemId: t.String({ format: 'uuid', description: 'Item UUID' }),
      itemUnitId: t.Optional(
        t.Nullable(
          t.String({
            format: 'uuid',
            description: 'Optional packaging unit UUID (defaults to base unit if omitted)',
          }),
        ),
      ),
      quantity: t.Integer({
        minimum: 1,
        description: 'Quantity in the selected unit',
        examples: [1],
      }),
      discountType: t.Optional(
        t.Union([t.Literal('percent'), t.Literal('amount')], {
          description: 'Per-line discount type',
          examples: ['percent'],
        }),
      ),
      discountValue: t.Optional(
        t.Number({
          minimum: 0,
          description: 'Per-line discount value',
          examples: [0],
        }),
      ),
    }),
    { minItems: 1, description: 'Line items to pause/hold' },
  ),
});

export const heldSaleIdParamSchema = t.Object({
  id: t.String({ format: 'uuid', description: 'Held sale UUID' }),
});

export const repaySaleSchema = t.Object({
  amount: t.Number({
    minimum: 0.01,
    description: 'Repayment amount in USD',
    examples: [10],
  }),
  paymentMethod: t.Optional(salePaymentMethodSchema),
  note: t.Optional(
    t.Nullable(
      t.String({
        maxLength: 255,
        description: 'Optional repayment note',
      }),
    ),
  ),
});
