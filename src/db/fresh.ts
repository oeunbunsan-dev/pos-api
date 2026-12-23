import { env } from '@/config/env';
import { closeDatabaseConnection, queryClient } from './index';
import { seed } from './seed';

const TABLES = [
  'receiving_lines',
  'receivings',
  'sale_lines',
  'sales',
  'order_items',
  'orders',
  'inventory_movements',
  'refresh_tokens',
  'products',
  'item_units',
  'items',
  'categories',
  'customers',
  'suppliers',
  'employees',
  'role_permissions',
  'users',
  'store_settings',
] as const;

async function fresh() {
  const force = process.argv.includes('--force');

  if (env.NODE_ENV === 'production' && !force) {
    throw new Error(
      'Refusing to wipe database in production. Pass --force if you really want to proceed.',
    );
  }

  console.log('Truncating all POS tables and resetting sequences...');
  const tableList = TABLES.map((t) => `"public"."${t}"`).join(', ');
  await queryClient.unsafe(`TRUNCATE TABLE ${tableList} RESTART IDENTITY CASCADE;`);
  console.log('All tables cleared.');

  await seed();
  console.log('Database refreshed with fresh seed data.');
}

fresh()
  .catch((err) => {
    console.error('Database refresh failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabaseConnection();
  });
