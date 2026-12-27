import { count, sql } from 'drizzle-orm';
import { BadRequestError } from '@/common/errors/app-error';
import { db } from '@/db';
import {
  auditLogs,
  categories,
  customerDebtLedger,
  customers,
  employees,
  items,
  itemUnits,
  receivingLines,
  receivings,
  rolePermissions,
  saleLines,
  sales,
  storeSettings,
  supplierItemCodes,
  suppliers,
  unitPresets,
  units,
} from '@/db/schema';
import { rolesService } from '@/modules/roles/roles.service';

export const BACKUP_TABLES = [
  'storeSettings',
  'rolePermissions',
  'employees',
  'categories',
  'units',
  'unitPresets',
  'customers',
  'suppliers',
  'items',
  'itemUnits',
  'supplierItemCodes',
  'sales',
  'saleLines',
  'customerDebtLedger',
  'receivings',
  'receivingLines',
  'auditLogs',
] as const;

export type BackupTableKey = (typeof BACKUP_TABLES)[number];

const DATE_FIELDS = new Set(['createdAt', 'updatedAt', 'expiresAt']);
const BATCH_SIZE = 200;

function reviveDates<T extends Record<string, unknown>>(row: T): T {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (DATE_FIELDS.has(key) && typeof value === 'string') {
      const parsed = new Date(value);
      result[key] = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
    } else {
      result[key] = value;
    }
  }
  return result as T;
}

async function insertInBatches(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: any,
  rows: Record<string, unknown>[],
) {
  if (!rows.length) return;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const chunk = rows.slice(i, i + BATCH_SIZE).map(reviveDates);
    await tx.insert(table).values(chunk).onConflictDoNothing();
  }
}

export const backupService = {
  async getSummary() {
    const [
      [storeSettingsCount],
      [rolePermissionsCount],
      [employeesCount],
      [categoriesCount],
      [unitsCount],
      [unitPresetsCount],
      [customersCount],
      [suppliersCount],
      [itemsCount],
      [itemUnitsCount],
      [supplierItemCodesCount],
      [salesCount],
      [saleLinesCount],
      [customerDebtLedgerCount],
      [receivingsCount],
      [receivingLinesCount],
      [auditLogsCount],
    ] = await Promise.all([
      db.select({ total: count() }).from(storeSettings),
      db.select({ total: count() }).from(rolePermissions),
      db.select({ total: count() }).from(employees),
      db.select({ total: count() }).from(categories),
      db.select({ total: count() }).from(units),
      db.select({ total: count() }).from(unitPresets),
      db.select({ total: count() }).from(customers),
      db.select({ total: count() }).from(suppliers),
      db.select({ total: count() }).from(items),
      db.select({ total: count() }).from(itemUnits),
      db.select({ total: count() }).from(supplierItemCodes),
      db.select({ total: count() }).from(sales),
      db.select({ total: count() }).from(saleLines),
      db.select({ total: count() }).from(customerDebtLedger),
      db.select({ total: count() }).from(receivings),
      db.select({ total: count() }).from(receivingLines),
      db.select({ total: count() }).from(auditLogs),
    ]);

    const counts: Record<BackupTableKey, number> = {
      storeSettings: Number(storeSettingsCount?.total ?? 0),
      rolePermissions: Number(rolePermissionsCount?.total ?? 0),
      employees: Number(employeesCount?.total ?? 0),
      categories: Number(categoriesCount?.total ?? 0),
      units: Number(unitsCount?.total ?? 0),
      unitPresets: Number(unitPresetsCount?.total ?? 0),
      customers: Number(customersCount?.total ?? 0),
      suppliers: Number(suppliersCount?.total ?? 0),
      items: Number(itemsCount?.total ?? 0),
      itemUnits: Number(itemUnitsCount?.total ?? 0),
      supplierItemCodes: Number(supplierItemCodesCount?.total ?? 0),
      sales: Number(salesCount?.total ?? 0),
      saleLines: Number(saleLinesCount?.total ?? 0),
      customerDebtLedger: Number(customerDebtLedgerCount?.total ?? 0),
      receivings: Number(receivingsCount?.total ?? 0),
      receivingLines: Number(receivingLinesCount?.total ?? 0),
      auditLogs: Number(auditLogsCount?.total ?? 0),
    };

    const totalRecords = Object.values(counts).reduce((sum, n) => sum + n, 0);

    return {
      generatedAt: new Date().toISOString(),
      tableCount: BACKUP_TABLES.length,
      totalRecords,
      counts,
    };
  },

  async exportBackup(actor: { id: string; username: string }) {
    const [
      storeSettingsRows,
      rolePermissionsRows,
      employeesRows,
      categoriesRows,
      unitsRows,
      unitPresetsRows,
      customersRows,
      suppliersRows,
      itemsRows,
      itemUnitsRows,
      supplierItemCodesRows,
      salesRows,
      saleLinesRows,
      customerDebtLedgerRows,
      receivingsRows,
      receivingLinesRows,
      auditLogsRows,
    ] = await Promise.all([
      db.select().from(storeSettings),
      db.select().from(rolePermissions),
      db.select().from(employees),
      db.select().from(categories),
      db.select().from(units),
      db.select().from(unitPresets),
      db.select().from(customers),
      db.select().from(suppliers),
      db.select().from(items),
      db.select().from(itemUnits),
      db.select().from(supplierItemCodes),
      db.select().from(sales),
      db.select().from(saleLines),
      db.select().from(customerDebtLedger),
      db.select().from(receivings),
      db.select().from(receivingLines),
      db.select().from(auditLogs),
    ]);

    const tables = {
      storeSettings: storeSettingsRows,
      rolePermissions: rolePermissionsRows,
      employees: employeesRows,
      categories: categoriesRows,
      units: unitsRows,
      unitPresets: unitPresetsRows,
      customers: customersRows,
      suppliers: suppliersRows,
      items: itemsRows,
      itemUnits: itemUnitsRows,
      supplierItemCodes: supplierItemCodesRows,
      sales: salesRows,
      saleLines: saleLinesRows,
      customerDebtLedger: customerDebtLedgerRows,
      receivings: receivingsRows,
      receivingLines: receivingLinesRows,
      auditLogs: auditLogsRows,
    };

    const counts: Record<BackupTableKey, number> = {
      storeSettings: storeSettingsRows.length,
      rolePermissions: rolePermissionsRows.length,
      employees: employeesRows.length,
      categories: categoriesRows.length,
      units: unitsRows.length,
      unitPresets: unitPresetsRows.length,
      customers: customersRows.length,
      suppliers: suppliersRows.length,
      items: itemsRows.length,
      itemUnits: itemUnitsRows.length,
      supplierItemCodes: supplierItemCodesRows.length,
      sales: salesRows.length,
      saleLines: saleLinesRows.length,
      customerDebtLedger: customerDebtLedgerRows.length,
      receivings: receivingsRows.length,
      receivingLines: receivingLinesRows.length,
      auditLogs: auditLogsRows.length,
    };

    const totalRecords = Object.values(counts).reduce((sum, n) => sum + n, 0);

    return {
      app: 'ekran-pos' as const,
      version: 1,
      exportedAt: new Date().toISOString(),
      exportedBy: {
        id: actor.id,
        username: actor.username,
      },
      totalRecords,
      counts,
      tables,
    };
  },

  async restoreBackup(payload: {
    app: 'ekran-pos';
    version: number;
    tables: Record<string, Record<string, unknown>[]>;
  }) {
    if (payload.app !== 'ekran-pos' || payload.version < 1) {
      throw new BadRequestError('Invalid backup file format.');
    }

    const tables = payload.tables ?? {};
    const getRows = (key: BackupTableKey): Record<string, unknown>[] =>
      Array.isArray(tables[key]) ? tables[key] : [];

    const employeeRows = getRows('employees');
    if (employeeRows.length === 0) {
      throw new BadRequestError(
        'Backup file must include at least one employee account so you are not locked out.',
      );
    }

    await db.transaction(async (tx) => {
      // Clear tables in child-before-parent order to satisfy foreign key constraints
      await tx.delete(auditLogs);
      await tx.delete(receivingLines);
      await tx.delete(receivings);
      await tx.delete(customerDebtLedger);
      await tx.delete(saleLines);
      await tx.delete(sales);
      await tx.delete(supplierItemCodes);
      await tx.delete(itemUnits);
      await tx.delete(items);
      await tx.delete(suppliers);
      await tx.delete(customers);
      await tx.delete(unitPresets);
      await tx.delete(units);
      await tx.delete(categories);
      await tx.delete(rolePermissions);
      await tx.delete(storeSettings);
      await tx.delete(employees);

      // Re-insert in parent-before-child order
      await insertInBatches(tx, storeSettings, getRows('storeSettings'));
      await insertInBatches(tx, rolePermissions, getRows('rolePermissions'));
      await insertInBatches(tx, employees, employeeRows);
      await insertInBatches(tx, categories, getRows('categories'));
      await insertInBatches(tx, units, getRows('units'));
      await insertInBatches(tx, unitPresets, getRows('unitPresets'));
      await insertInBatches(tx, customers, getRows('customers'));
      await insertInBatches(tx, suppliers, getRows('suppliers'));
      await insertInBatches(tx, items, getRows('items'));
      await insertInBatches(tx, itemUnits, getRows('itemUnits'));
      await insertInBatches(tx, supplierItemCodes, getRows('supplierItemCodes'));
      await insertInBatches(tx, sales, getRows('sales'));
      await insertInBatches(tx, saleLines, getRows('saleLines'));
      await insertInBatches(tx, customerDebtLedger, getRows('customerDebtLedger'));
      await insertInBatches(tx, receivings, getRows('receivings'));
      await insertInBatches(tx, receivingLines, getRows('receivingLines'));
      await insertInBatches(tx, auditLogs, getRows('auditLogs'));

      // Reset serial sequences so future inserts never collide with restored person_id values
      await tx.execute(
        sql`SELECT setval(pg_get_serial_sequence('employees', 'person_id'), COALESCE((SELECT MAX(person_id) FROM employees), 1), true);`,
      );
      await tx.execute(
        sql`SELECT setval(pg_get_serial_sequence('customers', 'person_id'), COALESCE((SELECT MAX(person_id) FROM customers), 1), true);`,
      );
      await tx.execute(
        sql`SELECT setval(pg_get_serial_sequence('suppliers', 'person_id'), COALESCE((SELECT MAX(person_id) FROM suppliers), 1), true);`,
      );
    });

    rolesService.invalidateCache();

    const restoredCounts: Record<BackupTableKey, number> = {
      storeSettings: getRows('storeSettings').length,
      rolePermissions: getRows('rolePermissions').length,
      employees: employeeRows.length,
      categories: getRows('categories').length,
      units: getRows('units').length,
      unitPresets: getRows('unitPresets').length,
      customers: getRows('customers').length,
      suppliers: getRows('suppliers').length,
      items: getRows('items').length,
      itemUnits: getRows('itemUnits').length,
      supplierItemCodes: getRows('supplierItemCodes').length,
      sales: getRows('sales').length,
      saleLines: getRows('saleLines').length,
      customerDebtLedger: getRows('customerDebtLedger').length,
      receivings: getRows('receivings').length,
      receivingLines: getRows('receivingLines').length,
      auditLogs: getRows('auditLogs').length,
    };

    return {
      restoredAt: new Date().toISOString(),
      totalRecords: Object.values(restoredCounts).reduce((sum, n) => sum + n, 0),
      counts: restoredCounts,
    };
  },
};
