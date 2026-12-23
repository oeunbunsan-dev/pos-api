import { t } from 'elysia';

export const adjustStockSchema = t.Object({
  productId: t.String({ format: 'uuid' }),
  type: t.Union([t.Literal('RESTOCK'), t.Literal('ADJUSTMENT'), t.Literal('RETURN')]),
  quantityChange: t.Integer({
    description: 'Positive to add stock, negative to deduct stock',
  }),
  reason: t.Optional(t.String({ maxLength: 500 })),
});

export const listMovementsQuerySchema = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1 })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100 })),
  productId: t.Optional(t.String({ format: 'uuid' })),
});
