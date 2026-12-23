import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export interface UnitPresetEntry {
  unitName: string;
  conversionFactor: number;
  isDefaultSale?: boolean;
  isDefaultReceive?: boolean;
}

export const units = pgTable('units', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 64 }).notNull().unique(),
  shortName: varchar('short_name', { length: 32 }),
  description: text('description'),
  defaultConversionFactor: integer('default_conversion_factor').notNull().default(1),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const unitPresets = pgTable('unit_presets', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 120 }).notNull().unique(),
  categoryName: varchar('category_name', { length: 120 }),
  brandName: varchar('brand_name', { length: 120 }),
  baseUnit: varchar('base_unit', { length: 64 }),
  description: text('description'),
  units: jsonb('units').$type<UnitPresetEntry[]>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Unit = typeof units.$inferSelect;
export type NewUnit = typeof units.$inferInsert;
export type UnitPreset = typeof unitPresets.$inferSelect;
export type NewUnitPreset = typeof unitPresets.$inferInsert;
