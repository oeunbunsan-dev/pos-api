import { and, asc, eq, ilike, ne, or, sql } from 'drizzle-orm';
import { BadRequestError, ConflictError, NotFoundError } from '@/common/errors/app-error';
import { db, queryClient } from '@/db';
import { unitPresets, units, type UnitPresetEntry } from '@/db/schema';

const DEFAULT_STARTER_UNITS = [
  { name: 'pcs', shortName: 'pcs', description: 'Individual piece / base unit', defaultConversionFactor: 1 },
  { name: 'bottle', shortName: 'btl', description: 'Single bottle', defaultConversionFactor: 1 },
  { name: 'can', shortName: 'can', description: 'Single can', defaultConversionFactor: 1 },
  { name: 'pack', shortName: 'pk', description: 'Multi-piece pack', defaultConversionFactor: 6 },
  { name: 'box', shortName: 'box', description: 'Standard box', defaultConversionFactor: 10 },
  { name: 'កន្លះកេស', shortName: '½ កេស', description: 'Half case (6 pcs)', defaultConversionFactor: 6 },
  { name: 'កេស', shortName: 'កេស', description: 'Full case (12 pcs)', defaultConversionFactor: 12 },
  { name: 'ឡូ', shortName: 'dz', description: 'Dozen (12 pcs)', defaultConversionFactor: 12 },
];

const DEFAULT_STARTER_PRESETS: Array<{
  name: string;
  categoryName?: string | null;
  brandName?: string | null;
  baseUnit?: string | null;
  description: string;
  units: UnitPresetEntry[];
}> = [
  {
    name: 'Engine Oil — 1 Case = 24 Cans',
    categoryName: 'Engine Oil',
    brandName: null,
    baseUnit: 'can',
    description: 'Standard 0.8L / 1L engine oil brands packed 24 cans per case',
    units: [{ unitName: 'កេស', conversionFactor: 24, isDefaultReceive: true }],
  },
  {
    name: 'Engine Oil — 1 Case = 12 Cans',
    categoryName: 'Engine Oil',
    brandName: null,
    baseUnit: 'can',
    description: 'Engine oil brands packed 12 cans per case',
    units: [{ unitName: 'កេស', conversionFactor: 12, isDefaultReceive: true }],
  },
  {
    name: 'Engine Oil — 1 Case = 6 Bottles (4L)',
    categoryName: 'Engine Oil',
    brandName: null,
    baseUnit: 'bottle',
    description: 'Larger 4L engine oil bottles packed 6 bottles per case',
    units: [{ unitName: 'កេស', conversionFactor: 6, isDefaultReceive: true }],
  },
  {
    name: 'កេស ×12 & កន្លះកេស ×6',
    categoryName: null,
    brandName: null,
    baseUnit: 'pcs',
    description: 'Standard case (12) and half-case (6) packaging',
    units: [
      { unitName: 'កន្លះកេស', conversionFactor: 6 },
      { unitName: 'កេស', conversionFactor: 12, isDefaultReceive: true },
    ],
  },
  {
    name: 'Beverage Case (×6 / ×24)',
    categoryName: null,
    brandName: null,
    baseUnit: 'can',
    description: '6-pack and 24-unit beverage case',
    units: [
      { unitName: 'pack', conversionFactor: 6 },
      { unitName: 'case', conversionFactor: 24, isDefaultReceive: true },
    ],
  },
  {
    name: 'Dozen / ឡូ (×12)',
    categoryName: null,
    brandName: null,
    baseUnit: 'pcs',
    description: '12 units per dozen',
    units: [{ unitName: 'ឡូ', conversionFactor: 12, isDefaultReceive: true }],
  },
  {
    name: 'Box (×10)',
    categoryName: null,
    brandName: null,
    baseUnit: 'pcs',
    description: '10 units per box',
    units: [{ unitName: 'box', conversionFactor: 10, isDefaultReceive: true }],
  },
];

const ENGINE_OIL_STARTER_PRESETS = DEFAULT_STARTER_PRESETS.filter(
  (p) => p.categoryName === 'Engine Oil',
);

let initPromise: Promise<void> | null = null;

async function ensureUnitsTablesAndSeed() {
  if (!initPromise) {
    initPromise = (async () => {
      await queryClient.unsafe(`
        CREATE TABLE IF NOT EXISTS "units" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "name" varchar(64) NOT NULL UNIQUE,
          "short_name" varchar(32),
          "description" text,
          "default_conversion_factor" integer DEFAULT 1 NOT NULL,
          "is_active" boolean DEFAULT true NOT NULL,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL,
          "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE TABLE IF NOT EXISTS "unit_presets" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "name" varchar(120) NOT NULL UNIQUE,
          "category_name" varchar(120),
          "brand_name" varchar(120),
          "base_unit" varchar(64),
          "description" text,
          "units" jsonb NOT NULL,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL,
          "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        ALTER TABLE "unit_presets" ADD COLUMN IF NOT EXISTS "category_name" varchar(120);
        ALTER TABLE "unit_presets" ADD COLUMN IF NOT EXISTS "brand_name" varchar(120);
        ALTER TABLE "unit_presets" ADD COLUMN IF NOT EXISTS "base_unit" varchar(64);
      `);

      const [{ count: unitCount }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(units);

      if (unitCount === 0) {
        await db.insert(units).values(DEFAULT_STARTER_UNITS).onConflictDoNothing();
      }

      const [{ count: presetCount }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(unitPresets);

      if (presetCount === 0) {
        await db.insert(unitPresets).values(DEFAULT_STARTER_PRESETS).onConflictDoNothing();
      } else {
        // Ensure Engine Oil starter presets exist on upgraded databases too
        const [{ count: oilCount }] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(unitPresets)
          .where(ilike(unitPresets.categoryName, 'Engine Oil'));
        if (oilCount === 0) {
          await db
            .insert(unitPresets)
            .values(ENGINE_OIL_STARTER_PRESETS)
            .onConflictDoNothing();
        }
      }

      // Normalize legacy seeded 'មួយកេស' -> 'កេស'
      await queryClient.unsafe(`
        UPDATE "units" SET "name" = 'កេស'
        WHERE "name" = 'មួយកេស'
          AND NOT EXISTS (SELECT 1 FROM "units" WHERE "name" = 'កេស');
        UPDATE "unit_presets"
        SET "units" = replace("units"::text, 'មួយកេស', 'កេស')::jsonb
        WHERE "units"::text LIKE '%មួយកេស%';
      `);
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export const unitsService = {
  async listUnits(filters?: { search?: string; activeOnly?: boolean }) {
    await ensureUnitsTablesAndSeed();
    const conditions = [];
    if (filters?.activeOnly) {
      conditions.push(eq(units.isActive, true));
    }
    if (filters?.search?.trim()) {
      const pattern = `%${filters.search.trim()}%`;
      conditions.push(or(ilike(units.name, pattern), ilike(units.shortName, pattern)));
    }
    const query = db.select().from(units);
    if (conditions.length > 0) {
      return query
        .where(and(...conditions))
        .orderBy(asc(units.defaultConversionFactor), asc(units.name));
    }
    return query.orderBy(asc(units.defaultConversionFactor), asc(units.name));
  },

  async createUnit(input: {
    name: string;
    shortName?: string | null;
    description?: string | null;
    defaultConversionFactor?: number;
    isActive?: boolean;
  }) {
    await ensureUnitsTablesAndSeed();
    const trimmedName = input.name.trim();
    if (!trimmedName) {
      throw new BadRequestError('Unit name cannot be empty');
    }

    const [duplicate] = await db
      .select({ id: units.id })
      .from(units)
      .where(ilike(units.name, trimmedName))
      .limit(1);
    if (duplicate) {
      throw new ConflictError(`Unit "${trimmedName}" already exists`);
    }

    const [created] = await db
      .insert(units)
      .values({
        name: trimmedName,
        shortName: input.shortName?.trim() || null,
        description: input.description?.trim() || null,
        defaultConversionFactor: Math.max(1, input.defaultConversionFactor ?? 1),
        isActive: input.isActive ?? true,
      })
      .returning();
    return created;
  },

  async ensureUnitExists(name: string) {
    await ensureUnitsTablesAndSeed();
    const trimmedName = name.trim();
    if (!trimmedName) return null;

    const [existing] = await db
      .select()
      .from(units)
      .where(ilike(units.name, trimmedName))
      .limit(1);
    if (existing) {
      return existing;
    }

    const [created] = await db
      .insert(units)
      .values({
        name: trimmedName,
        shortName: trimmedName.slice(0, 32),
        defaultConversionFactor: 1,
        isActive: true,
      })
      .onConflictDoNothing()
      .returning();
    return created ?? null;
  },

  async updateUnit(
    id: string,
    input: {
      name?: string;
      shortName?: string | null;
      description?: string | null;
      defaultConversionFactor?: number;
      isActive?: boolean;
    },
  ) {
    await ensureUnitsTablesAndSeed();
    let trimmedName: string | undefined;
    if (input.name !== undefined) {
      trimmedName = input.name.trim();
      if (!trimmedName) {
        throw new BadRequestError('Unit name cannot be empty');
      }
      const [duplicate] = await db
        .select({ id: units.id })
        .from(units)
        .where(and(ilike(units.name, trimmedName), ne(units.id, id)))
        .limit(1);
      if (duplicate) {
        throw new ConflictError(`Unit "${trimmedName}" already exists`);
      }
    }

    const [updated] = await db
      .update(units)
      .set({
        ...(trimmedName !== undefined ? { name: trimmedName } : {}),
        ...(input.shortName !== undefined
          ? { shortName: input.shortName?.trim() || null }
          : {}),
        ...(input.description !== undefined
          ? { description: input.description?.trim() || null }
          : {}),
        ...(input.defaultConversionFactor !== undefined
          ? { defaultConversionFactor: Math.max(1, input.defaultConversionFactor) }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(units.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError('Unit not found');
    }
    return updated;
  },

  async removeUnit(id: string) {
    await ensureUnitsTablesAndSeed();
    const [deleted] = await db.delete(units).where(eq(units.id, id)).returning();
    if (!deleted) {
      throw new NotFoundError('Unit not found');
    }
    return deleted;
  },

  async listPresets(filters?: { category?: string; brand?: string }) {
    await ensureUnitsTablesAndSeed();
    const conditions = [];
    if (filters?.category?.trim()) {
      conditions.push(ilike(unitPresets.categoryName, filters.category.trim()));
    }
    if (filters?.brand?.trim()) {
      conditions.push(ilike(unitPresets.brandName, filters.brand.trim()));
    }
    const query = db.select().from(unitPresets);
    if (conditions.length > 0) {
      return query
        .where(and(...conditions))
        .orderBy(
          asc(unitPresets.categoryName),
          asc(unitPresets.brandName),
          asc(unitPresets.name),
        );
    }
    return query.orderBy(
      asc(unitPresets.categoryName),
      asc(unitPresets.brandName),
      asc(unitPresets.name),
    );
  },

  async createPreset(input: {
    name: string;
    categoryName?: string | null;
    brandName?: string | null;
    baseUnit?: string | null;
    description?: string | null;
    units: UnitPresetEntry[];
  }) {
    await ensureUnitsTablesAndSeed();
    const normalizedUnits = input.units.map((u) => ({
      unitName: u.unitName.trim(),
      conversionFactor: Math.max(2, Math.floor(u.conversionFactor)),
      ...(u.isDefaultSale ? { isDefaultSale: true } : {}),
      ...(u.isDefaultReceive ? { isDefaultReceive: true } : {}),
    }));

    const [created] = await db
      .insert(unitPresets)
      .values({
        name: input.name.trim(),
        categoryName: input.categoryName?.trim() || null,
        brandName: input.brandName?.trim() || null,
        baseUnit: input.baseUnit?.trim() || null,
        description: input.description?.trim() || null,
        units: normalizedUnits,
      })
      .returning();
    return created;
  },

  async updatePreset(
    id: string,
    input: {
      name?: string;
      categoryName?: string | null;
      brandName?: string | null;
      baseUnit?: string | null;
      description?: string | null;
      units?: UnitPresetEntry[];
    },
  ) {
    await ensureUnitsTablesAndSeed();
    const [updated] = await db
      .update(unitPresets)
      .set({
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.categoryName !== undefined
          ? { categoryName: input.categoryName?.trim() || null }
          : {}),
        ...(input.brandName !== undefined
          ? { brandName: input.brandName?.trim() || null }
          : {}),
        ...(input.baseUnit !== undefined
          ? { baseUnit: input.baseUnit?.trim() || null }
          : {}),
        ...(input.description !== undefined
          ? { description: input.description?.trim() || null }
          : {}),
        ...(input.units !== undefined
          ? {
              units: input.units.map((u) => ({
                unitName: u.unitName.trim(),
                conversionFactor: Math.max(2, Math.floor(u.conversionFactor)),
                ...(u.isDefaultSale ? { isDefaultSale: true } : {}),
                ...(u.isDefaultReceive ? { isDefaultReceive: true } : {}),
              })),
            }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(unitPresets.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError('Unit preset not found');
    }
    return updated;
  },

  async removePreset(id: string) {
    await ensureUnitsTablesAndSeed();
    const [deleted] = await db
      .delete(unitPresets)
      .where(eq(unitPresets.id, id))
      .returning();
    if (!deleted) {
      throw new NotFoundError('Unit preset not found');
    }
    return deleted;
  },
};
