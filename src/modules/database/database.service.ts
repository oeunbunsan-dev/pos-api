import { randomBytes } from 'node:crypto';
import { ne, and, sql } from 'drizzle-orm';
import { BadRequestError } from '@/common/errors/app-error';
import { db, queryClient } from '@/db';
import { employees, refreshTokens } from '@/db/schema';
import { rolesService } from '@/modules/roles/roles.service';

export type TableDomain = 'sales' | 'catalog' | 'procurement' | 'system' | 'legacy';

export interface DbColumnSchema {
  name: string;
  dataType: string;
  udtName: string;
  nullable: boolean;
  defaultValue: string | null;
  isPrimaryKey: boolean;
  isUnique: boolean;
  isForeignKey: boolean;
  references?: {
    table: string;
    column: string;
    onDelete: string;
    onUpdate: string;
    constraintName: string;
  };
}

export interface DbIndexSchema {
  name: string;
  definition: string;
  isUnique: boolean;
  isPrimary: boolean;
}

export interface DbTableSchema {
  name: string;
  domain: TableDomain;
  rowCount: number;
  columns: DbColumnSchema[];
  indexes: DbIndexSchema[];
}

export interface DbRelationshipSchema {
  id: string;
  constraintName: string;
  sourceTable: string;
  sourceColumn: string;
  targetTable: string;
  targetColumn: string;
  onDelete: string;
  onUpdate: string;
  nullable: boolean;
}

export interface DbEnumSchema {
  name: string;
  values: string[];
}

export interface DatabaseSchemaResponse {
  generatedAt: string;
  source: 'live';
  databaseName: string;
  tableCount: number;
  relationshipCount: number;
  columnCount: number;
  enumCount: number;
  totalRows: number;
  tables: DbTableSchema[];
  relationships: DbRelationshipSchema[];
  enums: DbEnumSchema[];
}

export interface TruncateChallengeResponse {
  challengeId: string;
  confirmationCode: string;
  expiresAt: string;
  truncatedTables: string[];
  preservedTables: string[];
}

export interface TruncateDatabaseResponse {
  truncatedAt: string;
  truncatedTables: string[];
  preservedTables: string[];
  deletedEmployeesCount: number;
  preservedAdminsCount: number;
}

interface StoredTruncateChallenge {
  challengeId: string;
  code: string;
  actorId: string;
  expiresAt: number;
}

const TRUNCATE_CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const truncateChallenges = new Map<string, StoredTruncateChallenge>();

const TRUNCATED_TABLES = [
  'audit_logs',
  'held_sales',
  'customer_debt_ledger',
  'sale_lines',
  'sales',
  'receiving_lines',
  'receivings',
  'supplier_item_codes',
  'item_units',
  'items',
  'unit_presets',
  'units',
  'categories',
  'suppliers',
  'customers',
  'order_items',
  'orders',
  'inventory_movements',
  'products',
] as const;

const PRESERVED_TABLES = [
  'employees (Developer accounts only)',
  'refresh_tokens (Developer sessions only)',
  'role_permissions',
  'store_settings',
];

function generateConfirmationCode(): string {
  const bytes = randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `TRUNCATE-${suffix}`;
}

function purgeExpiredChallenges() {
  const now = Date.now();
  for (const [id, entry] of truncateChallenges.entries()) {
    if (entry.expiresAt <= now) {
      truncateChallenges.delete(id);
    }
  }
}

const TABLE_DOMAIN_MAP: Record<string, TableDomain> = {
  sales: 'sales',
  sale_lines: 'sales',
  held_sales: 'sales',
  customers: 'sales',
  customer_debt_ledger: 'sales',
  items: 'catalog',
  item_units: 'catalog',
  categories: 'catalog',
  units: 'catalog',
  unit_presets: 'catalog',
  suppliers: 'procurement',
  supplier_item_codes: 'procurement',
  receivings: 'procurement',
  receiving_lines: 'procurement',
  employees: 'system',
  refresh_tokens: 'system',
  role_permissions: 'system',
  audit_logs: 'system',
  store_settings: 'system',
  users: 'legacy',
  products: 'legacy',
  inventory_movements: 'legacy',
  orders: 'legacy',
  order_items: 'legacy',
};

const PG_ACTION_MAP: Record<string, string> = {
  a: 'NO ACTION',
  r: 'RESTRICT',
  c: 'CASCADE',
  n: 'SET NULL',
  d: 'SET DEFAULT',
};

function formatDataType(row: {
  data_type: string;
  udt_name: string;
  character_maximum_length: number | null;
  numeric_precision: number | null;
  numeric_scale: number | null;
}): string {
  if (row.data_type === 'USER-DEFINED') {
    return `enum(${row.udt_name})`;
  }
  if (row.data_type === 'character varying') {
    return row.character_maximum_length ? `varchar(${row.character_maximum_length})` : 'varchar';
  }
  if (row.data_type === 'numeric' && row.numeric_precision != null) {
    return `numeric(${row.numeric_precision},${row.numeric_scale ?? 0})`;
  }
  if (row.data_type === 'timestamp with time zone') {
    return 'timestamptz';
  }
  return row.data_type;
}

export const databaseService = {
  async getSchema(): Promise<DatabaseSchemaResponse> {
    const [
      dbNameRows,
      tableRows,
      columnRows,
      pkUniqueRows,
      fkRows,
      indexRows,
      enumRows,
    ] = await Promise.all([
      queryClient<{ current_database: string }[]>`SELECT current_database()`,
      queryClient<{ table_name: string; row_count: string }[]>`
        SELECT
          t.table_name,
          COALESCE(s.n_live_tup, 0)::text AS row_count
        FROM information_schema.tables t
        LEFT JOIN pg_stat_user_tables s
          ON s.schemaname = t.table_schema
          AND s.relname = t.table_name
        WHERE t.table_schema = 'public'
          AND t.table_type = 'BASE TABLE'
        ORDER BY t.table_name
      `,
      queryClient<{
        table_name: string;
        column_name: string;
        data_type: string;
        udt_name: string;
        is_nullable: string;
        column_default: string | null;
        character_maximum_length: number | null;
        numeric_precision: number | null;
        numeric_scale: number | null;
      }[]>`
        SELECT
          table_name,
          column_name,
          data_type,
          udt_name,
          is_nullable,
          column_default,
          character_maximum_length,
          numeric_precision,
          numeric_scale
        FROM information_schema.columns
        WHERE table_schema = 'public'
        ORDER BY table_name, ordinal_position
      `,
      queryClient<{
        table_name: string;
        column_name: string;
        constraint_type: string;
      }[]>`
        SELECT
          tc.table_name,
          kcu.column_name,
          tc.constraint_type
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name
          AND tc.table_schema = kcu.table_schema
        WHERE tc.table_schema = 'public'
          AND tc.constraint_type IN ('PRIMARY KEY', 'UNIQUE')
      `,
      queryClient<{
        constraint_name: string;
        source_table: string;
        source_column: string;
        target_table: string;
        target_column: string;
        delete_rule: string;
        update_rule: string;
      }[]>`
        SELECT
          con.conname AS constraint_name,
          src.relname AS source_table,
          src_att.attname AS source_column,
          tgt.relname AS target_table,
          tgt_att.attname AS target_column,
          con.confdeltype::text AS delete_rule,
          con.confupdtype::text AS update_rule
        FROM pg_constraint con
        JOIN pg_class src ON src.oid = con.conrelid
        JOIN pg_namespace src_ns ON src_ns.oid = src.relnamespace
        JOIN pg_class tgt ON tgt.oid = con.confrelid
        JOIN LATERAL unnest(con.conkey, con.confkey) WITH ORDINALITY AS cols(src_attnum, tgt_attnum, ord) ON true
        JOIN pg_attribute src_att ON src_att.attrelid = con.conrelid AND src_att.attnum = cols.src_attnum
        JOIN pg_attribute tgt_att ON tgt_att.attrelid = con.confrelid AND tgt_att.attnum = cols.tgt_attnum
        WHERE con.contype = 'f'
          AND src_ns.nspname = 'public'
        ORDER BY src.relname, con.conname, cols.ord
      `,
      queryClient<{
        tablename: string;
        indexname: string;
        indexdef: string;
      }[]>`
        SELECT tablename, indexname, indexdef
        FROM pg_indexes
        WHERE schemaname = 'public'
        ORDER BY tablename, indexname
      `,
      queryClient<{
        enum_name: string;
        enum_value: string;
      }[]>`
        SELECT
          t.typname AS enum_name,
          e.enumlabel AS enum_value
        FROM pg_type t
        JOIN pg_enum e ON t.oid = e.enumtypid
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'public'
        ORDER BY t.typname, e.enumsortorder
      `,
    ]);

    const pkSet = new Set<string>();
    const uniqueSet = new Set<string>();
    for (const row of pkUniqueRows) {
      const key = `${row.table_name}.${row.column_name}`;
      if (row.constraint_type === 'PRIMARY KEY') {
        pkSet.add(key);
      } else if (row.constraint_type === 'UNIQUE') {
        uniqueSet.add(key);
      }
    }

    const fkBySourceCol = new Map<
      string,
      {
        table: string;
        column: string;
        onDelete: string;
        onUpdate: string;
        constraintName: string;
      }
    >();

    const nullableByCol = new Map<string, boolean>();
    for (const col of columnRows) {
      nullableByCol.set(`${col.table_name}.${col.column_name}`, col.is_nullable === 'YES');
    }

    const relationships: DbRelationshipSchema[] = fkRows.map((fk) => {
      const onDelete = PG_ACTION_MAP[fk.delete_rule] ?? fk.delete_rule;
      const onUpdate = PG_ACTION_MAP[fk.update_rule] ?? fk.update_rule;
      const key = `${fk.source_table}.${fk.source_column}`;
      fkBySourceCol.set(key, {
        table: fk.target_table,
        column: fk.target_column,
        onDelete,
        onUpdate,
        constraintName: fk.constraint_name,
      });
      return {
        id: `${fk.source_table}.${fk.source_column}->${fk.target_table}.${fk.target_column}`,
        constraintName: fk.constraint_name,
        sourceTable: fk.source_table,
        sourceColumn: fk.source_column,
        targetTable: fk.target_table,
        targetColumn: fk.target_column,
        onDelete,
        onUpdate,
        nullable: nullableByCol.get(key) ?? false,
      };
    });

    const columnsByTable = new Map<string, DbColumnSchema[]>();
    for (const col of columnRows) {
      const key = `${col.table_name}.${col.column_name}`;
      const fkRef = fkBySourceCol.get(key);
      const list = columnsByTable.get(col.table_name) ?? [];
      list.push({
        name: col.column_name,
        dataType: formatDataType(col),
        udtName: col.udt_name,
        nullable: col.is_nullable === 'YES',
        defaultValue: col.column_default,
        isPrimaryKey: pkSet.has(key),
        isUnique: uniqueSet.has(key),
        isForeignKey: Boolean(fkRef),
        ...(fkRef ? { references: fkRef } : {}),
      });
      columnsByTable.set(col.table_name, list);
    }

    const indexesByTable = new Map<string, DbIndexSchema[]>();
    for (const idx of indexRows) {
      const list = indexesByTable.get(idx.tablename) ?? [];
      list.push({
        name: idx.indexname,
        definition: idx.indexdef,
        isUnique: idx.indexdef.toUpperCase().includes('CREATE UNIQUE INDEX'),
        isPrimary: idx.indexname.endsWith('_pkey'),
      });
      indexesByTable.set(idx.tablename, list);
    }

    const enumMap = new Map<string, string[]>();
    for (const row of enumRows) {
      const list = enumMap.get(row.enum_name) ?? [];
      list.push(row.enum_value);
      enumMap.set(row.enum_name, list);
    }
    const enums: DbEnumSchema[] = Array.from(enumMap.entries()).map(([name, values]) => ({
      name,
      values,
    }));

    const tables: DbTableSchema[] = tableRows
      .filter((t) => !t.table_name.startsWith('__drizzle'))
      .map((t) => ({
        name: t.table_name,
        domain: TABLE_DOMAIN_MAP[t.table_name] ?? 'system',
        rowCount: Number(t.row_count) || 0,
        columns: columnsByTable.get(t.table_name) ?? [],
        indexes: indexesByTable.get(t.table_name) ?? [],
      }));

    const totalRows = tables.reduce((sum, t) => sum + t.rowCount, 0);
    const columnCount = tables.reduce((sum, t) => sum + t.columns.length, 0);

    return {
      generatedAt: new Date().toISOString(),
      source: 'live',
      databaseName: dbNameRows[0]?.current_database ?? 'pos_db',
      tableCount: tables.length,
      relationshipCount: relationships.length,
      columnCount,
      enumCount: enums.length,
      totalRows,
      tables,
      relationships,
      enums,
    };
  },

  createTruncateChallenge(actorId: string): TruncateChallengeResponse {
    purgeExpiredChallenges();
    const challengeId = randomBytes(16).toString('hex');
    const code = generateConfirmationCode();
    const expiresAtMs = Date.now() + TRUNCATE_CHALLENGE_TTL_MS;

    truncateChallenges.set(challengeId, {
      challengeId,
      code,
      actorId,
      expiresAt: expiresAtMs,
    });

    return {
      challengeId,
      confirmationCode: code,
      expiresAt: new Date(expiresAtMs).toISOString(),
      truncatedTables: [...TRUNCATED_TABLES],
      preservedTables: [...PRESERVED_TABLES],
    };
  },

  async truncateAllData(params: {
    actorId: string;
    challengeId: string;
    confirmationCode: string;
  }): Promise<TruncateDatabaseResponse> {
    purgeExpiredChallenges();
    const stored = truncateChallenges.get(params.challengeId);
    if (!stored || stored.actorId !== params.actorId) {
      throw new BadRequestError(
        'Confirmation code is invalid or expired. Please request a new code.',
      );
    }

    const submitted = params.confirmationCode.trim().toUpperCase();
    if (submitted !== stored.code) {
      throw new BadRequestError(
        'Confirmation code does not match. Please type the exact code shown.',
      );
    }

    // Consume the one-time challenge immediately
    truncateChallenges.delete(params.challengeId);

    // Check which tables currently exist in public schema so legacy tables never fail
    const existingRows = await queryClient<{ table_name: string }[]>`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `;
    const existingSet = new Set(existingRows.map((r) => r.table_name));
    const tablesToTruncate = TRUNCATED_TABLES.filter((t) => existingSet.has(t));

    let deletedEmployeesCount = 0;
    let preservedAdminsCount = 0;

    await db.transaction(async (tx) => {
      if (tablesToTruncate.length > 0) {
        const quotedTables = tablesToTruncate.map((t) => `"public"."${t}"`).join(', ');
        await tx.execute(sql.raw(`TRUNCATE TABLE ${quotedTables} RESTART IDENTITY CASCADE`));
      }

      // Remove non-Developer employees and their refresh tokens while keeping Developer accounts intact
      const nonAdmins = await tx
        .select({ id: employees.id })
        .from(employees)
        .where(and(ne(employees.role, 'admin'), ne(employees.id, params.actorId)));

      if (nonAdmins.length > 0) {
        for (const emp of nonAdmins) {
          await tx.delete(refreshTokens).where(sql`${refreshTokens.employeeId} = ${emp.id}`);
          await tx.delete(employees).where(sql`${employees.id} = ${emp.id}`);
        }
        deletedEmployeesCount = nonAdmins.length;
      }

      const remainingAdmins = await tx.select({ id: employees.id }).from(employees);
      preservedAdminsCount = remainingAdmins.length;

      // Reset serial sequences cleanly
      await tx.execute(
        sql`SELECT setval(pg_get_serial_sequence('customers', 'person_id'), 1, false);`,
      );
      await tx.execute(
        sql`SELECT setval(pg_get_serial_sequence('suppliers', 'person_id'), 1, false);`,
      );
      await tx.execute(
        sql`SELECT setval(pg_get_serial_sequence('employees', 'person_id'), COALESCE((SELECT MAX(person_id) FROM employees), 1), true);`,
      );
    });

    rolesService.invalidateCache();

    return {
      truncatedAt: new Date().toISOString(),
      truncatedTables: [...tablesToTruncate],
      preservedTables: [...PRESERVED_TABLES],
      deletedEmployeesCount,
      preservedAdminsCount,
    };
  },
};
