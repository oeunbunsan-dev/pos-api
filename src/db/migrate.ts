import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { closeDatabaseConnection, db, queryClient } from './index';

interface JournalEntry {
  idx: number;
  when: number;
  tag: string;
}

const MIGRATIONS_FOLDER = join(process.cwd(), 'drizzle');

async function ensureMultiUnitSchemaIdempotent() {
  await queryClient.unsafe(`
    CREATE TABLE IF NOT EXISTS "item_units" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "item_id" uuid NOT NULL,
      "unit_name" varchar(32) NOT NULL,
      "conversion_factor" integer DEFAULT 1 NOT NULL,
      "barcode" varchar(64),
      "cost_price" numeric(12, 2) DEFAULT '0.00' NOT NULL,
      "selling_price" numeric(12, 2) DEFAULT '0.00' NOT NULL,
      "is_base_unit" boolean DEFAULT false NOT NULL,
      "is_default_sale" boolean DEFAULT false NOT NULL,
      "is_default_receive" boolean DEFAULT false NOT NULL,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL,
      "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT "item_units_barcode_unique" UNIQUE("barcode"),
      CONSTRAINT "item_units_item_id_unit_name_unique" UNIQUE("item_id","unit_name")
    );
  `);

  await queryClient.unsafe(`
    ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "base_unit" varchar(32) DEFAULT 'pcs' NOT NULL;
    ALTER TABLE "sale_lines" ADD COLUMN IF NOT EXISTS "item_unit_id" uuid;
    ALTER TABLE "sale_lines" ADD COLUMN IF NOT EXISTS "unit_name" varchar(32) DEFAULT 'pcs' NOT NULL;
    ALTER TABLE "sale_lines" ADD COLUMN IF NOT EXISTS "conversion_factor" integer DEFAULT 1 NOT NULL;
    ALTER TABLE "sale_lines" ADD COLUMN IF NOT EXISTS "base_quantity" integer DEFAULT 1 NOT NULL;
    ALTER TABLE "receiving_lines" ADD COLUMN IF NOT EXISTS "item_unit_id" uuid;
    ALTER TABLE "receiving_lines" ADD COLUMN IF NOT EXISTS "unit_name" varchar(32) DEFAULT 'pcs' NOT NULL;
    ALTER TABLE "receiving_lines" ADD COLUMN IF NOT EXISTS "conversion_factor" integer DEFAULT 1 NOT NULL;
    ALTER TABLE "receiving_lines" ADD COLUMN IF NOT EXISTS "base_quantity" integer DEFAULT 1 NOT NULL;
  `);

  await queryClient.unsafe(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'item_units_item_id_items_id_fk') THEN
        ALTER TABLE "item_units"
          ADD CONSTRAINT "item_units_item_id_items_id_fk"
          FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sale_lines_item_unit_id_item_units_id_fk') THEN
        ALTER TABLE "sale_lines"
          ADD CONSTRAINT "sale_lines_item_unit_id_item_units_id_fk"
          FOREIGN KEY ("item_unit_id") REFERENCES "public"."item_units"("id") ON DELETE set null ON UPDATE no action;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'receiving_lines_item_unit_id_item_units_id_fk') THEN
        ALTER TABLE "receiving_lines"
          ADD CONSTRAINT "receiving_lines_item_unit_id_item_units_id_fk"
          FOREIGN KEY ("item_unit_id") REFERENCES "public"."item_units"("id") ON DELETE set null ON UPDATE no action;
      END IF;
    END $$;
  `);

  await queryClient.unsafe(`
    UPDATE "sale_lines" SET "base_quantity" = "quantity" WHERE "conversion_factor" = 1 AND "base_quantity" != "quantity";
    UPDATE "receiving_lines" SET "base_quantity" = "quantity" WHERE "conversion_factor" = 1 AND "base_quantity" != "quantity";
    INSERT INTO "item_units" ("item_id", "unit_name", "conversion_factor", "barcode", "cost_price", "selling_price", "is_base_unit", "is_default_sale", "is_default_receive")
    SELECT "id", "base_unit", 1, "upc", "cost_price", "selling_price", true, true, true
    FROM "items"
    ON CONFLICT ("item_id", "unit_name") DO NOTHING;
  `);
}

async function baselineExistingPushedDatabase() {
  await queryClient.unsafe(`
    CREATE SCHEMA IF NOT EXISTS "drizzle";
    CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    );
  `);

  const journalRaw = readFileSync(join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf-8');
  const journal = JSON.parse(journalRaw) as { entries: JournalEntry[] };

  for (const entry of journal.entries) {
    const sqlContent = readFileSync(join(MIGRATIONS_FOLDER, `${entry.tag}.sql`), 'utf-8');
    const hash = createHash('sha256').update(sqlContent).digest('hex');
    await queryClient`
      INSERT INTO "drizzle"."__drizzle_migrations" ("hash", "created_at")
      VALUES (${hash}, ${entry.when})
    `;
  }
}

export async function runMigrations() {
  console.log('Checking database migrations...');

  const [{ items_exists }] = await queryClient<Array<{ items_exists: string | null }>>`
    SELECT to_regclass('public.items') AS items_exists
  `;
  const [{ migrations_table }] = await queryClient<Array<{ migrations_table: string | null }>>`
    SELECT to_regclass('drizzle.__drizzle_migrations') AS migrations_table
  `;

  let migrationCount = 0;
  if (migrations_table) {
    const [{ total }] = await queryClient<Array<{ total: string }>>`
      SELECT count(*)::text AS total FROM "drizzle"."__drizzle_migrations"
    `;
    migrationCount = Number(total);
  }

  if (items_exists && migrationCount === 0) {
    console.log(
      'Detected existing database initialized via db:push. Applying idempotent multi-unit schema updates and baselining Drizzle migrations...',
    );
    await ensureMultiUnitSchemaIdempotent();
    await baselineExistingPushedDatabase();
    console.log('Database schema upgraded and baselined.');
    return;
  }

  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  console.log('Database migrations completed.');
}

if (import.meta.main) {
  runMigrations()
    .catch((err) => {
      console.error('Database migration failed:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeDatabaseConnection();
    });
}
