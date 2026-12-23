import { t } from 'elysia';

export const createCategorySchema = t.Object({
  name: t.String({ minLength: 1, maxLength: 120 }),
  description: t.Optional(t.String({ maxLength: 500 })),
  isActive: t.Optional(t.Boolean()),
});

export const updateCategorySchema = t.Partial(createCategorySchema);

export const categoryIdParamSchema = t.Object({
  id: t.String({ format: 'uuid' }),
});
