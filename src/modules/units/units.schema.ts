import { t } from 'elysia';

export const unitIdParamSchema = t.Object({
  id: t.String({ format: 'uuid' }),
});

export const listUnitsQuerySchema = t.Object({
  search: t.Optional(t.String({ maxLength: 64 })),
  activeOnly: t.Optional(t.Union([t.Boolean(), t.String()])),
});

export const createUnitSchema = t.Object({
  name: t.String({ minLength: 1, maxLength: 64 }),
  shortName: t.Optional(t.Nullable(t.String({ maxLength: 32 }))),
  description: t.Optional(t.Nullable(t.String({ maxLength: 500 }))),
  defaultConversionFactor: t.Optional(t.Integer({ minimum: 1 })),
  isActive: t.Optional(t.Boolean()),
});

export const updateUnitSchema = t.Object({
  name: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
  shortName: t.Optional(t.Nullable(t.String({ maxLength: 32 }))),
  description: t.Optional(t.Nullable(t.String({ maxLength: 500 }))),
  defaultConversionFactor: t.Optional(t.Integer({ minimum: 1 })),
  isActive: t.Optional(t.Boolean()),
});

export const unitPresetEntrySchema = t.Object({
  unitName: t.String({ minLength: 1, maxLength: 64 }),
  conversionFactor: t.Integer({ minimum: 2 }),
  isDefaultSale: t.Optional(t.Boolean()),
  isDefaultReceive: t.Optional(t.Boolean()),
});

export const listUnitPresetsQuerySchema = t.Object({
  category: t.Optional(t.String({ maxLength: 120 })),
  brand: t.Optional(t.String({ maxLength: 120 })),
});

export const createUnitPresetSchema = t.Object({
  name: t.String({ minLength: 1, maxLength: 120 }),
  categoryName: t.Optional(t.Nullable(t.String({ maxLength: 120 }))),
  brandName: t.Optional(t.Nullable(t.String({ maxLength: 120 }))),
  baseUnit: t.Optional(t.Nullable(t.String({ maxLength: 64 }))),
  description: t.Optional(t.Nullable(t.String({ maxLength: 500 }))),
  units: t.Array(unitPresetEntrySchema, { minItems: 1 }),
});

export const updateUnitPresetSchema = t.Object({
  name: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
  categoryName: t.Optional(t.Nullable(t.String({ maxLength: 120 }))),
  brandName: t.Optional(t.Nullable(t.String({ maxLength: 120 }))),
  baseUnit: t.Optional(t.Nullable(t.String({ maxLength: 64 }))),
  description: t.Optional(t.Nullable(t.String({ maxLength: 500 }))),
  units: t.Optional(t.Array(unitPresetEntrySchema, { minItems: 1 })),
});
