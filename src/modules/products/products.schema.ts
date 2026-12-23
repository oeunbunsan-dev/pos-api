import { t } from 'elysia';

export const createProductSchema = t.Object({
  categoryId: t.Optional(t.Nullable(t.String({ format: 'uuid' }))),
  name: t.String({ minLength: 1, maxLength: 180 }),
  sku: t.String({ minLength: 1, maxLength: 64 }),
  barcode: t.Optional(t.Nullable(t.String({ maxLength: 64 }))),
  description: t.Optional(t.Nullable(t.String({ maxLength: 1000 }))),
  price: t.Number({ minimum: 0 }),
  cost: t.Optional(t.Number({ minimum: 0 })),
  stockQuantity: t.Optional(t.Integer({ minimum: 0 })),
  lowStockThreshold: t.Optional(t.Integer({ minimum: 0 })),
  isActive: t.Optional(t.Boolean()),
});

export const updateProductSchema = t.Partial(createProductSchema);

export const productIdParamSchema = t.Object({
  id: t.String({ format: 'uuid' }),
});

export const barcodeParamSchema = t.Object({
  barcode: t.String({ minLength: 1, maxLength: 64 }),
});

export const listProductsQuerySchema = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1 })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100 })),
  search: t.Optional(t.String()),
  categoryId: t.Optional(t.String({ format: 'uuid' })),
  isActive: t.Optional(t.Union([t.Literal('true'), t.Literal('false')])),
});
