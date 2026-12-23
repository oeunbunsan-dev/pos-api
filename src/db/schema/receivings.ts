import {
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { employees } from './employees';
import { items, itemUnits } from './items';
import { suppliers } from './suppliers';

export const receivingModeEnum = pgEnum('receiving_mode', ['receive', 'return']);
export const receivingPaymentTypeEnum = pgEnum('receiving_payment_type', [
  'cash',
  'bank',
  'credit',
]);

export const receivings = pgTable('receivings', {
  id: uuid('id').defaultRandom().primaryKey(),
  poNumber: varchar('po_number', { length: 64 }).notNull(),
  mode: receivingModeEnum('mode').notNull().default('receive'),
  supplierId: uuid('supplier_id')
    .notNull()
    .references(() => suppliers.id, { onDelete: 'restrict' }),
  employeeId: uuid('employee_id')
    .notNull()
    .references(() => employees.id, { onDelete: 'restrict' }),
  location: varchar('location', { length: 120 }).notNull().default('Phnom Penh'),
  paymentType: receivingPaymentTypeEnum('payment_type').notNull().default('cash'),
  notes: text('notes'),
  totalUnits: integer('total_units').notNull().default(0),
  totalCost: numeric('total_cost', { precision: 12, scale: 2 }).notNull().default('0.00'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const receivingLines = pgTable('receiving_lines', {
  id: uuid('id').defaultRandom().primaryKey(),
  receivingId: uuid('receiving_id')
    .notNull()
    .references(() => receivings.id, { onDelete: 'cascade' }),
  itemId: uuid('item_id').references(() => items.id, { onDelete: 'set null' }),
  itemUnitId: uuid('item_unit_id').references(() => itemUnits.id, { onDelete: 'set null' }),
  itemName: varchar('item_name', { length: 255 }).notNull(),
  unitName: varchar('unit_name', { length: 64 }).notNull().default('pcs'),
  sourceLineNo: varchar('source_line_no', { length: 32 }),
  conversionFactor: integer('conversion_factor').notNull().default(1),
  upc: varchar('upc', { length: 64 }),
  unitCost: numeric('unit_cost', { precision: 12, scale: 2 }).notNull(),
  quantity: integer('quantity').notNull(),
  baseQuantity: integer('base_quantity').notNull().default(1),
  lineTotal: numeric('line_total', { precision: 12, scale: 2 }).notNull(),
});

export type Receiving = typeof receivings.$inferSelect;
export type NewReceiving = typeof receivings.$inferInsert;
export type ReceivingLine = typeof receivingLines.$inferSelect;
export type NewReceivingLine = typeof receivingLines.$inferInsert;
export type ReceivingMode = (typeof receivingModeEnum.enumValues)[number];
export type ReceivingPaymentType = (typeof receivingPaymentTypeEnum.enumValues)[number];
