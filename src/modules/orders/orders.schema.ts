import { t } from 'elysia';

export const createOrderSchema = t.Object({
  customerId: t.Optional(t.Nullable(t.String({ format: 'uuid' }))),
  paymentMethod: t.Union([
    t.Literal('CASH'),
    t.Literal('CARD'),
    t.Literal('QR'),
    t.Literal('TRANSFER'),
  ]),
  taxRate: t.Optional(t.Number({ minimum: 0, maximum: 1, default: 0 })),
  discountAmount: t.Optional(t.Number({ minimum: 0, default: 0 })),
  amountPaid: t.Number({ minimum: 0 }),
  notes: t.Optional(t.Nullable(t.String({ maxLength: 500 }))),
  items: t.Array(
    t.Object({
      productId: t.String({ format: 'uuid' }),
      quantity: t.Integer({ minimum: 1 }),
    }),
    { minItems: 1 },
  ),
});

export const cancelOrderSchema = t.Object({
  status: t.Union([t.Literal('VOIDED'), t.Literal('REFUNDED')]),
  reason: t.Optional(t.String({ maxLength: 500 })),
});

export const orderIdParamSchema = t.Object({
  id: t.String({ format: 'uuid' }),
});

export const listOrdersQuerySchema = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1 })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100 })),
  status: t.Optional(
    t.Union([t.Literal('COMPLETED'), t.Literal('VOIDED'), t.Literal('REFUNDED')]),
  ),
  customerId: t.Optional(t.String({ format: 'uuid' })),
});
