import {
  boolean,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const items = pgTable('items', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  upc: varchar('upc', { length: 64 }).unique(),
  categoryFullPath: varchar('category_full_path', { length: 255 }).notNull(),
  baseUnit: varchar('base_unit', { length: 64 }).notNull().default('pcs'),
  costPrice: numeric('cost_price', { precision: 12, scale: 4 }).notNull().default('0.0000'),
  sellingPrice: numeric('selling_price', { precision: 12, scale: 4 }).notNull().default('0.0000'),
  quantity: integer('quantity'),
  lowStockThreshold: integer('low_stock_threshold').notNull().default(5),
  imageUrl: text('image_url'),
  isKit: boolean('is_kit').notNull().default(false),
  needsReview: boolean('needs_review').notNull().default(false),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const itemUnits = pgTable(
  'item_units',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    unitName: varchar('unit_name', { length: 64 }).notNull(),
    conversionFactor: integer('conversion_factor').notNull().default(1),
    barcode: varchar('barcode', { length: 64 }).unique(),
    costPrice: numeric('cost_price', { precision: 12, scale: 4 }).notNull().default('0.0000'),
    sellingPrice: numeric('selling_price', { precision: 12, scale: 4 }).notNull().default('0.0000'),
    isBaseUnit: boolean('is_base_unit').notNull().default(false),
    isDefaultSale: boolean('is_default_sale').notNull().default(false),
    isDefaultReceive: boolean('is_default_receive').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique('item_units_item_id_unit_name_unique').on(table.itemId, table.unitName)],
);

export type Item = typeof items.$inferSelect;
export type NewItem = typeof items.$inferInsert;
export type ItemUnit = typeof itemUnits.$inferSelect;
export type NewItemUnit = typeof itemUnits.$inferInsert;
