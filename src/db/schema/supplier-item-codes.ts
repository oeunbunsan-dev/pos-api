import { index, numeric, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { items } from './items';
import { suppliers } from './suppliers';

export const supplierItemCodes = pgTable(
  'supplier_item_codes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    supplierSku: varchar('supplier_sku', { length: 128 }),
    supplierItemName: varchar('supplier_item_name', { length: 255 }),
    lastCostPrice: numeric('last_cost_price', { precision: 12, scale: 2 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('supplier_item_codes_supplier_idx').on(table.supplierId),
    index('supplier_item_codes_item_idx').on(table.itemId),
    index('supplier_item_codes_sku_idx').on(table.supplierId, table.supplierSku),
  ],
);

export type SupplierItemCode = typeof supplierItemCodes.$inferSelect;
export type NewSupplierItemCode = typeof supplierItemCodes.$inferInsert;
