import {
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { customers } from './customers';
import { employees } from './employees';
import { items, itemUnits } from './items';

export const salePaymentMethodEnum = pgEnum('sale_payment_method', ['cash', 'khqr', 'card']);
export const saleStatusEnum = pgEnum('sale_status', ['completed', 'refunded']);
export const debtLedgerTypeEnum = pgEnum('customer_debt_ledger_type', [
  'sale_credit',
  'repayment',
  'refund',
  'adjustment',
]);

export const sales = pgTable('sales', {
  id: uuid('id').defaultRandom().primaryKey(),
  invoiceNo: varchar('invoice_no', { length: 40 }).notNull().unique(),
  customerId: uuid('customer_id').references(() => customers.id, {
    onDelete: 'set null',
  }),
  employeeId: uuid('employee_id')
    .notNull()
    .references(() => employees.id, { onDelete: 'restrict' }),
  paymentMethod: salePaymentMethodEnum('payment_method').notNull().default('cash'),
  subtotal: numeric('subtotal', { precision: 12, scale: 2 }).notNull(),
  discountPercent: numeric('discount_percent', { precision: 5, scale: 2 }).notNull().default('0'),
  discountAmount: numeric('discount_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  total: numeric('total', { precision: 12, scale: 2 }).notNull(),
  previousDebt: numeric('previous_debt', { precision: 12, scale: 2 }).notNull().default('0.00'),
  totalDebt: numeric('total_debt', { precision: 12, scale: 2 }).notNull().default('0.00'),
  khrRate: integer('khr_rate').notNull().default(4100),
  totalKhr: integer('total_khr').notNull(),
  paid: numeric('paid', { precision: 12, scale: 2 }).notNull(),
  remainingDebt: numeric('remaining_debt', { precision: 12, scale: 2 }).notNull().default('0.00'),
  change: numeric('change', { precision: 12, scale: 2 }).notNull().default('0.00'),
  status: saleStatusEnum('status').notNull().default('completed'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const customerDebtLedger = pgTable('customer_debt_ledger', {
  id: uuid('id').defaultRandom().primaryKey(),
  customerId: uuid('customer_id')
    .notNull()
    .references(() => customers.id, { onDelete: 'cascade' }),
  saleId: uuid('sale_id').references(() => sales.id, { onDelete: 'set null' }),
  employeeId: uuid('employee_id').references(() => employees.id, { onDelete: 'set null' }),
  type: debtLedgerTypeEnum('type').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  balanceBefore: numeric('balance_before', { precision: 12, scale: 2 }).notNull(),
  balanceAfter: numeric('balance_after', { precision: 12, scale: 2 }).notNull(),
  paymentMethod: salePaymentMethodEnum('payment_method').default('cash'),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const saleLines = pgTable('sale_lines', {
  id: uuid('id').defaultRandom().primaryKey(),
  saleId: uuid('sale_id')
    .notNull()
    .references(() => sales.id, { onDelete: 'cascade' }),
  itemId: uuid('item_id').references(() => items.id, { onDelete: 'set null' }),
  itemUnitId: uuid('item_unit_id').references(() => itemUnits.id, { onDelete: 'set null' }),
  itemName: varchar('item_name', { length: 255 }).notNull(),
  unitName: varchar('unit_name', { length: 32 }).notNull().default('pcs'),
  conversionFactor: integer('conversion_factor').notNull().default(1),
  unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 12, scale: 2 }).notNull(),
  quantity: integer('quantity').notNull(),
  baseQuantity: integer('base_quantity').notNull().default(1),
  discountType: varchar('discount_type', { length: 16 }).notNull().default('percent'),
  discountValue: numeric('discount_value', { precision: 12, scale: 2 }).notNull().default('0.00'),
  discountAmount: numeric('discount_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  lineTotal: numeric('line_total', { precision: 12, scale: 2 }).notNull(),
  lineProfit: numeric('line_profit', { precision: 12, scale: 2 }).notNull(),
});

export interface HeldSaleLineSnapshot {
  itemId: string;
  itemUnitId?: string | null;
  itemName: string;
  unitName: string;
  conversionFactor: number;
  unitPrice: number;
  quantity: number;
  discountType?: 'percent' | 'amount';
  discountValue?: number;
}

export const heldSales = pgTable('held_sales', {
  id: uuid('id').defaultRandom().primaryKey(),
  holdCode: varchar('hold_code', { length: 40 }).notNull().unique(),
  note: text('note'),
  customerId: uuid('customer_id').references(() => customers.id, {
    onDelete: 'set null',
  }),
  employeeId: uuid('employee_id')
    .notNull()
    .references(() => employees.id, { onDelete: 'restrict' }),
  discountPercent: numeric('discount_percent', { precision: 5, scale: 2 }).notNull().default('0'),
  estimatedTotal: numeric('estimated_total', { precision: 12, scale: 2 }).notNull().default('0.00'),
  itemCount: integer('item_count').notNull().default(0),
  lines: jsonb('lines').$type<HeldSaleLineSnapshot[]>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Sale = typeof sales.$inferSelect;
export type NewSale = typeof sales.$inferInsert;
export type SaleLine = typeof saleLines.$inferSelect;
export type NewSaleLine = typeof saleLines.$inferInsert;
export type SalePaymentMethod = (typeof salePaymentMethodEnum.enumValues)[number];
export type SaleStatus = (typeof saleStatusEnum.enumValues)[number];
export type DebtLedgerEntry = typeof customerDebtLedger.$inferSelect;
export type NewDebtLedgerEntry = typeof customerDebtLedger.$inferInsert;
export type DebtLedgerType = (typeof debtLedgerTypeEnum.enumValues)[number];
export type HeldSale = typeof heldSales.$inferSelect;
export type NewHeldSale = typeof heldSales.$inferInsert;
