import { relations } from 'drizzle-orm';
import { auditLogs } from './audit-logs';
import { categories } from './categories';
import { customers } from './customers';
import { employees } from './employees';
import { inventoryMovements } from './inventory';
import { items, itemUnits } from './items';
import { orderItems, orders } from './orders';
import { products } from './products';
import { receivingLines, receivings } from './receivings';
import { refreshTokens } from './refresh-tokens';
import { rolePermissions } from './role-permissions';
import { customerDebtLedger, heldSales, saleLines, sales } from './sales';
import { storeSettings } from './settings';
import { supplierItemCodes } from './supplier-item-codes';
import { suppliers } from './suppliers';
import { users } from './users';

export * from './users';
export * from './employees';
export * from './refresh-tokens';
export * from './categories';
export * from './units';
export * from './products';
export * from './items';
export * from './inventory';
export * from './customers';
export * from './suppliers';
export * from './supplier-item-codes';
export * from './orders';
export * from './sales';
export * from './receivings';
export * from './settings';
export * from './audit-logs';
export * from './role-permissions';

export const categoriesRelations = relations(categories, ({ many }) => ({
  products: many(products),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
  inventoryMovements: many(inventoryMovements),
  orderItems: many(orderItems),
}));

export const inventoryMovementsRelations = relations(inventoryMovements, ({ one }) => ({
  product: one(products, {
    fields: [inventoryMovements.productId],
    references: [products.id],
  }),
  user: one(users, {
    fields: [inventoryMovements.userId],
    references: [users.id],
  }),
}));

export const customersRelations = relations(customers, ({ many }) => ({
  orders: many(orders),
  sales: many(sales),
  heldSales: many(heldSales),
  debtLedger: many(customerDebtLedger),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, {
    fields: [orders.customerId],
    references: [customers.id],
  }),
  cashier: one(users, {
    fields: [orders.cashierId],
    references: [users.id],
  }),
  items: many(orderItems),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
}));

export const employeesRelations = relations(employees, ({ many }) => ({
  refreshTokens: many(refreshTokens),
  sales: many(sales),
  heldSales: many(heldSales),
  receivings: many(receivings),
  auditLogs: many(auditLogs),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  actor: one(employees, {
    fields: [auditLogs.actorId],
    references: [employees.id],
  }),
}));

export const refreshTokensRelations = relations(refreshTokens, ({ one }) => ({
  employee: one(employees, {
    fields: [refreshTokens.employeeId],
    references: [employees.id],
  }),
}));

export const itemsRelations = relations(items, ({ many }) => ({
  units: many(itemUnits),
  saleLines: many(saleLines),
  receivingLines: many(receivingLines),
}));

export const itemUnitsRelations = relations(itemUnits, ({ one, many }) => ({
  item: one(items, {
    fields: [itemUnits.itemId],
    references: [items.id],
  }),
  saleLines: many(saleLines),
  receivingLines: many(receivingLines),
}));

export const suppliersRelations = relations(suppliers, ({ many }) => ({
  receivings: many(receivings),
  itemCodes: many(supplierItemCodes),
}));

export const supplierItemCodesRelations = relations(supplierItemCodes, ({ one }) => ({
  supplier: one(suppliers, {
    fields: [supplierItemCodes.supplierId],
    references: [suppliers.id],
  }),
  item: one(items, {
    fields: [supplierItemCodes.itemId],
    references: [items.id],
  }),
}));

export const salesRelations = relations(sales, ({ one, many }) => ({
  customer: one(customers, {
    fields: [sales.customerId],
    references: [customers.id],
  }),
  employee: one(employees, {
    fields: [sales.employeeId],
    references: [employees.id],
  }),
  lines: many(saleLines),
}));

export const saleLinesRelations = relations(saleLines, ({ one }) => ({
  sale: one(sales, {
    fields: [saleLines.saleId],
    references: [sales.id],
  }),
  item: one(items, {
    fields: [saleLines.itemId],
    references: [items.id],
  }),
  itemUnit: one(itemUnits, {
    fields: [saleLines.itemUnitId],
    references: [itemUnits.id],
  }),
}));

export const receivingsRelations = relations(receivings, ({ one, many }) => ({
  supplier: one(suppliers, {
    fields: [receivings.supplierId],
    references: [suppliers.id],
  }),
  employee: one(employees, {
    fields: [receivings.employeeId],
    references: [employees.id],
  }),
  lines: many(receivingLines),
}));

export const receivingLinesRelations = relations(receivingLines, ({ one }) => ({
  receiving: one(receivings, {
    fields: [receivingLines.receivingId],
    references: [receivings.id],
  }),
  item: one(items, {
    fields: [receivingLines.itemId],
    references: [items.id],
  }),
  itemUnit: one(itemUnits, {
    fields: [receivingLines.itemUnitId],
    references: [itemUnits.id],
  }),
}));

export const customerDebtLedgerRelations = relations(customerDebtLedger, ({ one }) => ({
  customer: one(customers, {
    fields: [customerDebtLedger.customerId],
    references: [customers.id],
  }),
  sale: one(sales, {
    fields: [customerDebtLedger.saleId],
    references: [sales.id],
  }),
  employee: one(employees, {
    fields: [customerDebtLedger.employeeId],
    references: [employees.id],
  }),
}));

export const heldSalesRelations = relations(heldSales, ({ one }) => ({
  customer: one(customers, {
    fields: [heldSales.customerId],
    references: [customers.id],
  }),
  employee: one(employees, {
    fields: [heldSales.employeeId],
    references: [employees.id],
  }),
}));

export { rolePermissions, storeSettings };
