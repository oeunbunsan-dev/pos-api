import { and, asc, count, desc, eq, gt, ilike, inArray, isNull, lte, ne, or } from 'drizzle-orm';
import { BadRequestError, ConflictError, NotFoundError } from '@/common/errors/app-error';
import {
  getStockAlertTransition,
  type StockTransitionAlert,
  telegramService,
} from '@/common/services/telegram.service';
import { parsePagination } from '@/common/utils/response';
import { db } from '@/db';
import { type Item, type ItemUnit, items, itemUnits, supplierItemCodes } from '@/db/schema';
import { unitsService } from '@/modules/units/units.service';

const INVISIBLE_CHARS_RE = /[\u200B-\u200D\uFEFF]/g;

function normalizeMatchText(value: string): string {
  return value.replace(INVISIBLE_CHARS_RE, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function tokenizeForFuzzy(value: string): string[] {
  const cleaned = normalizeMatchText(value)
    .replace(/[()[\]{},.;:/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];
  return Array.from(new Set(cleaned.split(' ').filter((tok) => tok.length >= 2)));
}

function extractPartCodes(value: string): string[] {
  // Captures part codes & dimensions like "18.9*30*5", "03-022", "k93-6902", "s51", "click", "015"
  const matches = normalizeMatchText(value).match(/[a-z0-9]+(?:[-*x.][a-z0-9]+)+|[a-z]+\d+|\d{3,}/g);
  return matches ? Array.from(new Set(matches)) : [];
}

function scoreItemSimilarity(queryName: string, candidateName: string): number {
  const qNorm = normalizeMatchText(queryName);
  const cNorm = normalizeMatchText(candidateName);
  if (!qNorm || !cNorm) return 0;
  if (qNorm === cNorm) return 95;
  if (cNorm.includes(qNorm) || qNorm.includes(cNorm)) {
    const ratio = Math.min(qNorm.length, cNorm.length) / Math.max(qNorm.length, cNorm.length);
    return Math.round(68 + ratio * 22);
  }

  const qTokens = tokenizeForFuzzy(qNorm);
  const cTokens = tokenizeForFuzzy(cNorm);
  if (qTokens.length === 0 || cTokens.length === 0) return 0;

  const cSet = new Set(cTokens);
  let shared = 0;
  for (const t of qTokens) {
    if (cSet.has(t)) shared += 1;
  }

  const unionSize = new Set([...qTokens, ...cTokens]).size;
  let score = unionSize > 0 ? (shared / unionSize) * 80 : 0;

  // Boost when exact part codes / dimensions overlap (e.g. 18.9*30*5 or 03-022)
  const qCodes = extractPartCodes(qNorm);
  const cCodes = new Set(extractPartCodes(cNorm));
  if (qCodes.length > 0 && cCodes.size > 0) {
    let codeHits = 0;
    for (const code of qCodes) {
      if (cCodes.has(code)) codeHits += 1;
    }
    if (codeHits > 0) {
      score = Math.min(92, score + (codeHits / qCodes.length) * 35);
    }
  }

  return Math.round(score);
}

export async function upsertSupplierItemAlias(
  executor: DbExecutor,
  params: {
    supplierId: string;
    itemId: string;
    supplierSku?: string | null;
    supplierItemName?: string | null;
    lastCostPrice?: number | null;
  },
) {
  const sku = params.supplierSku?.trim() || null;
  const itemName = params.supplierItemName
    ? params.supplierItemName.replace(INVISIBLE_CHARS_RE, '').replace(/\s+/g, ' ').trim()
    : null;
  if (!sku && !itemName) return;

  const existing = sku
    ? await executor.query.supplierItemCodes.findFirst({
        where: and(
          eq(supplierItemCodes.supplierId, params.supplierId),
          eq(supplierItemCodes.supplierSku, sku),
        ),
      })
    : itemName
      ? await executor.query.supplierItemCodes.findFirst({
          where: and(
            eq(supplierItemCodes.supplierId, params.supplierId),
            ilike(supplierItemCodes.supplierItemName, itemName),
          ),
        })
      : undefined;

  if (existing) {
    await executor
      .update(supplierItemCodes)
      .set({
        itemId: params.itemId,
        supplierSku: sku ?? existing.supplierSku,
        supplierItemName: itemName ?? existing.supplierItemName,
        lastCostPrice:
          params.lastCostPrice !== undefined && params.lastCostPrice !== null
            ? params.lastCostPrice.toFixed(2)
            : existing.lastCostPrice,
        updatedAt: new Date(),
      })
      .where(eq(supplierItemCodes.id, existing.id));
  } else {
    await executor.insert(supplierItemCodes).values({
      supplierId: params.supplierId,
      itemId: params.itemId,
      supplierSku: sku,
      supplierItemName: itemName,
      lastCostPrice:
        params.lastCostPrice !== undefined && params.lastCostPrice !== null
          ? params.lastCostPrice.toFixed(2)
          : null,
    });
  }
}

export interface ItemUnitInput {
  id?: string;
  unitName: string;
  conversionFactor: number;
  barcode?: string | null;
  costPrice: number;
  sellingPrice: number;
  isBaseUnit?: boolean;
  isDefaultSale?: boolean;
  isDefaultReceive?: boolean;
}

export function formatItemUnit(unit: ItemUnit) {
  return {
    id: unit.id,
    itemId: unit.itemId,
    unitName: unit.unitName,
    conversionFactor: unit.conversionFactor,
    barcode: unit.barcode ?? null,
    costPrice: Number(unit.costPrice),
    sellingPrice: Number(unit.sellingPrice),
    isBaseUnit: unit.isBaseUnit,
    isDefaultSale: unit.isDefaultSale,
    isDefaultReceive: unit.isDefaultReceive,
    createdAt: unit.createdAt,
    updatedAt: unit.updatedAt,
  };
}

function sortUnits(units: ItemUnit[]): ItemUnit[] {
  return [...units].sort((a, b) => {
    if (a.isBaseUnit !== b.isBaseUnit) return a.isBaseUnit ? -1 : 1;
    if (a.conversionFactor !== b.conversionFactor) {
      return a.conversionFactor - b.conversionFactor;
    }
    return a.unitName.localeCompare(b.unitName);
  });
}

export function formatItem(
  item: Item,
  units: ItemUnit[] = [],
  opts?: { matchedUnit?: ItemUnit | null },
) {
  const formattedUnits = sortUnits(units).map(formatItemUnit);
  return {
    id: item.id,
    name: item.name,
    upc: item.upc ?? null,
    categoryFullPath: item.categoryFullPath,
    baseUnit: item.baseUnit,
    costPrice: Number(item.costPrice),
    sellingPrice: Number(item.sellingPrice),
    quantity: item.quantity,
    lowStockThreshold: item.lowStockThreshold,
    imageUrl: item.imageUrl ?? null,
    isKit: item.isKit,
    needsReview: item.needsReview,
    notes: item.notes ?? null,
    units: formattedUnits,
    ...(opts?.matchedUnit !== undefined
      ? { matchedUnit: opts.matchedUnit ? formatItemUnit(opts.matchedUnit) : null }
      : {}),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

function computeEan13CheckDigit(first12Digits: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(first12Digits[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  return (10 - (sum % 10)) % 10;
}

function buildRandomInStoreEan13(): string {
  // Prefix "20" is reserved by GS1 for in-store / internal retail barcodes
  let body = '20';
  for (let i = 0; i < 10; i++) {
    body += Math.floor(Math.random() * 10).toString();
  }
  return `${body}${computeEan13CheckDigit(body)}`;
}

type DbExecutor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

async function assertBarcodeAvailable(
  executor: DbExecutor,
  barcode: string,
  opts: { excludeItemId?: string; excludeUnitId?: string } = {},
) {
  const existingItem = await executor.query.items.findFirst({
    where: opts.excludeItemId
      ? and(eq(items.upc, barcode), ne(items.id, opts.excludeItemId))
      : eq(items.upc, barcode),
    columns: { id: true },
  });
  if (existingItem) {
    throw new ConflictError(`Barcode "${barcode}" is already assigned to another item`);
  }

  const existingUnit = await executor.query.itemUnits.findFirst({
    where: opts.excludeUnitId
      ? and(eq(itemUnits.barcode, barcode), ne(itemUnits.id, opts.excludeUnitId))
      : opts.excludeItemId
        ? and(eq(itemUnits.barcode, barcode), ne(itemUnits.itemId, opts.excludeItemId))
        : eq(itemUnits.barcode, barcode),
    columns: { id: true, itemId: true },
  });
  if (existingUnit) {
    throw new ConflictError(`Barcode "${barcode}" is already assigned to another packaging unit`);
  }
}

interface NormalizedUnit {
  id?: string;
  unitName: string;
  conversionFactor: number;
  barcode: string | null;
  costPrice: number;
  sellingPrice: number;
  isBaseUnit: boolean;
  isDefaultSale: boolean;
  isDefaultReceive: boolean;
}

function normalizeItemUnits(
  rawUnits: ItemUnitInput[] | undefined,
  fallback: {
    baseUnit: string;
    upc: string | null;
    costPrice: number;
    sellingPrice: number;
  },
): NormalizedUnit[] {
  const fallbackBaseName = fallback.baseUnit.trim() || 'pcs';

  if (!rawUnits || rawUnits.length === 0) {
    return [
      {
        unitName: fallbackBaseName,
        conversionFactor: 1,
        barcode: fallback.upc,
        costPrice: fallback.costPrice,
        sellingPrice: fallback.sellingPrice,
        isBaseUnit: true,
        isDefaultSale: true,
        isDefaultReceive: true,
      },
    ];
  }

  const normalized: NormalizedUnit[] = rawUnits.map((u) => {
    const unitName = u.unitName.trim();
    if (!unitName) {
      throw new BadRequestError('Unit name cannot be empty');
    }
    if (!Number.isInteger(u.conversionFactor) || u.conversionFactor < 1) {
      throw new BadRequestError(`Conversion factor for "${unitName}" must be an integer >= 1`);
    }
    if (u.isBaseUnit && u.conversionFactor !== 1) {
      throw new BadRequestError(`Base unit "${unitName}" must have conversionFactor = 1`);
    }
    return {
      id: u.id,
      unitName,
      conversionFactor: u.conversionFactor,
      barcode: u.barcode?.trim() || null,
      costPrice: u.costPrice,
      sellingPrice: u.sellingPrice,
      isBaseUnit: Boolean(u.isBaseUnit),
      isDefaultSale: Boolean(u.isDefaultSale),
      isDefaultReceive: Boolean(u.isDefaultReceive),
    };
  });

  // Ensure a single base unit exists with conversionFactor = 1
  const explicitBases = normalized.filter((u) => u.isBaseUnit);
  if (explicitBases.length > 1) {
    throw new BadRequestError('An item can only have one base unit');
  }
  if (explicitBases.length === 0) {
    const factorOne = normalized.find((u) => u.conversionFactor === 1);
    if (factorOne) {
      factorOne.isBaseUnit = true;
    } else {
      normalized.unshift({
        unitName: fallbackBaseName,
        conversionFactor: 1,
        barcode: fallback.upc,
        costPrice: fallback.costPrice,
        sellingPrice: fallback.sellingPrice,
        isBaseUnit: true,
        isDefaultSale: !normalized.some((u) => u.isDefaultSale),
        isDefaultReceive: !normalized.some((u) => u.isDefaultReceive),
      });
    }
  }

  // Validate unique unitName and barcode within the item
  const seenNames = new Set<string>();
  const seenBarcodes = new Set<string>();
  for (const unit of normalized) {
    const lowerName = unit.unitName.toLowerCase();
    if (seenNames.has(lowerName)) {
      throw new BadRequestError(`Duplicate unit name "${unit.unitName}" on item`);
    }
    seenNames.add(lowerName);

    if (unit.barcode) {
      if (seenBarcodes.has(unit.barcode)) {
        throw new BadRequestError(`Duplicate barcode "${unit.barcode}" across units of the same item`);
      }
      seenBarcodes.add(unit.barcode);
    }
  }

  // Guarantee exactly one default sale unit and one default receive unit
  const baseUnitEntry = normalized.find((u) => u.isBaseUnit)!;
  if (!normalized.some((u) => u.isDefaultSale)) {
    baseUnitEntry.isDefaultSale = true;
  } else {
    let foundSale = false;
    for (const u of normalized) {
      if (u.isDefaultSale) {
        if (foundSale) u.isDefaultSale = false;
        foundSale = true;
      }
    }
  }

  if (!normalized.some((u) => u.isDefaultReceive)) {
    baseUnitEntry.isDefaultReceive = true;
  } else {
    let foundReceive = false;
    for (const u of normalized) {
      if (u.isDefaultReceive) {
        if (foundReceive) u.isDefaultReceive = false;
        foundReceive = true;
      }
    }
  }

  return normalized;
}

async function fetchUnitsByItemIds(itemIds: string[]): Promise<Map<string, ItemUnit[]>> {
  const map = new Map<string, ItemUnit[]>();
  if (itemIds.length === 0) return map;

  const rows = await db
    .select()
    .from(itemUnits)
    .where(inArray(itemUnits.itemId, itemIds))
    .orderBy(desc(itemUnits.isBaseUnit), asc(itemUnits.conversionFactor), asc(itemUnits.unitName));

  for (const row of rows) {
    const list = map.get(row.itemId) ?? [];
    list.push(row);
    map.set(row.itemId, list);
  }
  return map;
}

export const itemsService = {
  async list(filters: {
    page?: number;
    limit?: number;
    search?: string;
    field?: 'all' | 'name' | 'upc' | 'category';
    category?: string;
    stockStatus?: 'all' | 'in_stock' | 'low_stock' | 'out_of_stock' | 'untracked';
    needsReview?: boolean | 'true' | 'false';
  }) {
    const { page, limit, offset } = parsePagination(filters.page ?? 1, filters.limit ?? 9);

    const conditions = [];
    const term = filters.search?.trim();
    const field = filters.field ?? 'all';

    if (term) {
      const matchingUnitItemIds =
        field === 'upc' || field === 'all'
          ? (
              await db
                .select({ itemId: itemUnits.itemId })
                .from(itemUnits)
                .where(ilike(itemUnits.barcode, `%${term}%`))
            ).map((r) => r.itemId)
          : [];

      if (field === 'name') {
        conditions.push(ilike(items.name, `%${term}%`));
      } else if (field === 'upc') {
        conditions.push(
          matchingUnitItemIds.length > 0
            ? or(ilike(items.upc, `%${term}%`), inArray(items.id, matchingUnitItemIds))
            : ilike(items.upc, `%${term}%`),
        );
      } else if (field === 'category') {
        conditions.push(ilike(items.categoryFullPath, `%${term}%`));
      } else {
        conditions.push(
          or(
            ilike(items.name, `%${term}%`),
            ilike(items.upc, `%${term}%`),
            ilike(items.categoryFullPath, `%${term}%`),
            ...(matchingUnitItemIds.length > 0 ? [inArray(items.id, matchingUnitItemIds)] : []),
          ),
        );
      }
    }

    if (filters.category?.trim()) {
      conditions.push(eq(items.categoryFullPath, filters.category.trim()));
    }

    if (filters.stockStatus === 'out_of_stock') {
      conditions.push(eq(items.quantity, 0));
    } else if (filters.stockStatus === 'low_stock') {
      conditions.push(and(gt(items.quantity, 0), lte(items.quantity, items.lowStockThreshold)));
    } else if (filters.stockStatus === 'in_stock') {
      conditions.push(or(isNull(items.quantity), gt(items.quantity, 0)));
    } else if (filters.stockStatus === 'untracked') {
      conditions.push(isNull(items.quantity));
    }

    if (filters.needsReview === true || filters.needsReview === 'true') {
      conditions.push(eq(items.needsReview, true));
    } else if (filters.needsReview === false || filters.needsReview === 'false') {
      conditions.push(eq(items.needsReview, false));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, [{ total }]] = await Promise.all([
      db
        .select()
        .from(items)
        .where(where)
        .orderBy(desc(items.createdAt))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() }).from(items).where(where),
    ]);

    const unitsByItemId = await fetchUnitsByItemIds(rows.map((r) => r.id));

    return {
      items: rows.map((row) => formatItem(row, unitsByItemId.get(row.id) ?? [])),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async getById(id: string) {
    const item = await db.query.items.findFirst({
      where: eq(items.id, id),
    });
    if (!item) {
      throw new NotFoundError('Item not found');
    }
    const units = await db.select().from(itemUnits).where(eq(itemUnits.itemId, id));
    return formatItem(item, units);
  },

  async getByUpc(upc: string) {
    const normalized = upc.trim();

    // 1. Check packaging unit barcodes first (e.g. box barcode vs single bottle barcode)
    const matchedUnitRow = await db.query.itemUnits.findFirst({
      where: eq(itemUnits.barcode, normalized),
    });
    if (matchedUnitRow) {
      const item = await db.query.items.findFirst({
        where: eq(items.id, matchedUnitRow.itemId),
      });
      if (item) {
        const units = await db.select().from(itemUnits).where(eq(itemUnits.itemId, item.id));
        return formatItem(item, units, { matchedUnit: matchedUnitRow });
      }
    }

    // 2. Fall back to items.upc (base item barcode)
    const item = await db.query.items.findFirst({
      where: eq(items.upc, normalized),
    });
    if (!item) {
      throw new NotFoundError(`Item with barcode "${normalized}" not found`);
    }
    const units = await db.select().from(itemUnits).where(eq(itemUnits.itemId, item.id));
    const defaultUnit =
      units.find((u) => u.isBaseUnit) ?? units.find((u) => u.isDefaultSale) ?? units[0] ?? null;
    return formatItem(item, units, { matchedUnit: defaultUnit });
  },

  async generateUniqueUpc() {
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = buildRandomInStoreEan13();
      const [existingItem, existingUnit] = await Promise.all([
        db.query.items.findFirst({
          where: eq(items.upc, candidate),
          columns: { id: true },
        }),
        db.query.itemUnits.findFirst({
          where: eq(itemUnits.barcode, candidate),
          columns: { id: true },
        }),
      ]);
      if (!existingItem && !existingUnit) {
        return { upc: candidate, format: 'EAN-13' as const };
      }
    }
    throw new ConflictError('Failed to generate a unique barcode. Please retry.');
  },

  async create(input: {
    name: string;
    upc?: string | null;
    categoryFullPath: string;
    baseUnit?: string;
    costPrice?: number;
    sellingPrice?: number;
    quantity?: number | null;
    lowStockThreshold?: number;
    imageUrl?: string | null;
    isKit?: boolean;
    needsReview?: boolean;
    notes?: string | null;
    units?: ItemUnitInput[];
  }) {
    const createdResult = await db.transaction(async (tx) => {
      const normalizedUpc = input.upc?.trim() || null;
      const baseCost = input.costPrice ?? 0;
      const baseSelling = input.sellingPrice ?? 0;
      const normalizedUnits = normalizeItemUnits(input.units, {
        baseUnit: input.baseUnit ?? 'pcs',
        upc: normalizedUpc,
        costPrice: baseCost,
        sellingPrice: baseSelling,
      });

      const baseUnitEntry = normalizedUnits.find((u) => u.isBaseUnit)!;
      const effectiveUpc = baseUnitEntry.barcode ?? normalizedUpc;
      if (!baseUnitEntry.barcode && effectiveUpc) {
        baseUnitEntry.barcode = effectiveUpc;
      }

      // Check barcode availability across both items.upc and item_units.barcode
      const barcodesToCheck = new Set<string>();
      if (effectiveUpc) barcodesToCheck.add(effectiveUpc);
      for (const unit of normalizedUnits) {
        if (unit.barcode) barcodesToCheck.add(unit.barcode);
      }
      for (const code of barcodesToCheck) {
        await assertBarcodeAvailable(tx, code);
      }

      const [created] = await tx
        .insert(items)
        .values({
          name: input.name.trim(),
          upc: effectiveUpc,
          categoryFullPath: input.categoryFullPath.trim(),
          baseUnit: baseUnitEntry.unitName,
          costPrice: baseUnitEntry.costPrice.toFixed(4),
          sellingPrice: baseUnitEntry.sellingPrice.toFixed(4),
          quantity: input.quantity === undefined ? null : input.quantity,
          lowStockThreshold: input.lowStockThreshold ?? 5,
          imageUrl: input.imageUrl?.trim() || null,
          isKit: input.isKit ?? false,
          needsReview: input.needsReview ?? false,
          notes: input.notes?.trim() || null,
        })
        .returning();

      const createdUnits = await tx
        .insert(itemUnits)
        .values(
          normalizedUnits.map((u) => ({
            itemId: created.id,
            unitName: u.unitName,
            conversionFactor: u.conversionFactor,
            barcode: u.barcode,
            costPrice: u.costPrice.toFixed(4),
            sellingPrice: u.sellingPrice.toFixed(4),
            isBaseUnit: u.isBaseUnit,
            isDefaultSale: u.isDefaultSale,
            isDefaultReceive: u.isDefaultReceive,
          })),
        )
        .returning();

      return formatItem(created, createdUnits);
    });

    await unitsService.ensureUnitExists(createdResult.baseUnit).catch(() => {});

    return createdResult;
  },

  async update(
    id: string,
    input: {
      name?: string;
      upc?: string | null;
      categoryFullPath?: string;
      baseUnit?: string;
      costPrice?: number;
      sellingPrice?: number;
      quantity?: number | null;
      lowStockThreshold?: number;
      imageUrl?: string | null;
      isKit?: boolean;
      needsReview?: boolean;
      notes?: string | null;
      units?: ItemUnitInput[];
    },
  ) {
    let stockAlert: StockTransitionAlert | null = null;

    const updatedResult = await db.transaction(async (tx) => {
      const existingItem = await tx.query.items.findFirst({
        where: eq(items.id, id),
      });
      if (!existingItem) {
        throw new NotFoundError('Item not found');
      }

      const existingUnits = await tx
        .select()
        .from(itemUnits)
        .where(eq(itemUnits.itemId, id));

      const updates: Partial<typeof items.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (input.name !== undefined) updates.name = input.name.trim();
      if (input.categoryFullPath !== undefined) {
        updates.categoryFullPath = input.categoryFullPath.trim();
      }
      if (input.quantity !== undefined) updates.quantity = input.quantity;
      if (input.lowStockThreshold !== undefined) {
        updates.lowStockThreshold = input.lowStockThreshold;
      }
      if (input.imageUrl !== undefined) updates.imageUrl = input.imageUrl?.trim() || null;
      if (input.isKit !== undefined) updates.isKit = input.isKit;
      if (input.needsReview !== undefined) updates.needsReview = input.needsReview;
      if (input.notes !== undefined) updates.notes = input.notes?.trim() || null;

      if (input.units !== undefined) {
        const normalizedUnits = normalizeItemUnits(input.units, {
          baseUnit: input.baseUnit ?? existingItem.baseUnit,
          upc: input.upc !== undefined ? input.upc?.trim() || null : existingItem.upc,
          costPrice: input.costPrice ?? Number(existingItem.costPrice),
          sellingPrice: input.sellingPrice ?? Number(existingItem.sellingPrice),
        });

        const baseUnitEntry = normalizedUnits.find((u) => u.isBaseUnit)!;
        const effectiveUpc = baseUnitEntry.barcode ?? null;

        // Validate barcodes against other items/units
        for (const unit of normalizedUnits) {
          if (unit.barcode) {
            await assertBarcodeAvailable(tx, unit.barcode, { excludeItemId: id });
          }
        }

        updates.baseUnit = baseUnitEntry.unitName;
        updates.upc = effectiveUpc;
        updates.costPrice = baseUnitEntry.costPrice.toFixed(4);
        updates.sellingPrice = baseUnitEntry.sellingPrice.toFixed(4);

        const [updatedItem] = await tx
          .update(items)
          .set(updates)
          .where(eq(items.id, id))
          .returning();

        // Reconcile item_units: preserve IDs where possible so historical FKs remain linked
        const existingById = new Map(existingUnits.map((u) => [u.id, u]));
        const existingByName = new Map(
          existingUnits.map((u) => [u.unitName.toLowerCase(), u]),
        );
        const keptIds = new Set<string>();

        // Temporarily clear barcodes on existing rows of this item to avoid swap conflicts
        if (existingUnits.length > 0) {
          await tx
            .update(itemUnits)
            .set({ barcode: null })
            .where(eq(itemUnits.itemId, id));
        }

        const matchedTargets: Array<{ targetId: string | null; unit: NormalizedUnit }> = [];
        for (const unit of normalizedUnits) {
          const match =
            (unit.id && existingById.get(unit.id)) ||
            existingByName.get(unit.unitName.toLowerCase()) ||
            (unit.isBaseUnit ? existingUnits.find((u) => u.isBaseUnit) : undefined);

          if (match && !keptIds.has(match.id)) {
            keptIds.add(match.id);
            matchedTargets.push({ targetId: match.id, unit });
          } else {
            matchedTargets.push({ targetId: null, unit });
          }
        }

        // Delete removed units first to avoid unitName unique conflicts during renames
        const removedIds = existingUnits
          .filter((u) => !keptIds.has(u.id))
          .map((u) => u.id);
        if (removedIds.length > 0) {
          await tx.delete(itemUnits).where(inArray(itemUnits.id, removedIds));
        }

        // Update existing units & insert new ones
        const finalUnits: ItemUnit[] = [];
        for (const { targetId, unit } of matchedTargets) {
          if (targetId) {
            const [updatedUnit] = await tx
              .update(itemUnits)
              .set({
                unitName: unit.unitName,
                conversionFactor: unit.conversionFactor,
                barcode: unit.barcode,
                costPrice: unit.costPrice.toFixed(4),
                sellingPrice: unit.sellingPrice.toFixed(4),
                isBaseUnit: unit.isBaseUnit,
                isDefaultSale: unit.isDefaultSale,
                isDefaultReceive: unit.isDefaultReceive,
                updatedAt: new Date(),
              })
              .where(eq(itemUnits.id, targetId))
              .returning();
            finalUnits.push(updatedUnit);
          } else {
            const [insertedUnit] = await tx
              .insert(itemUnits)
              .values({
                itemId: id,
                unitName: unit.unitName,
                conversionFactor: unit.conversionFactor,
                barcode: unit.barcode,
                costPrice: unit.costPrice.toFixed(4),
                sellingPrice: unit.sellingPrice.toFixed(4),
                isBaseUnit: unit.isBaseUnit,
                isDefaultSale: unit.isDefaultSale,
                isDefaultReceive: unit.isDefaultReceive,
              })
              .returning();
            finalUnits.push(insertedUnit);
          }
        }

        const transition = getStockAlertTransition({
          previousQuantity: existingItem.quantity,
          newQuantity: updatedItem.quantity,
          lowStockThreshold: updatedItem.lowStockThreshold,
        });
        if (transition && updatedItem.quantity !== null) {
          stockAlert = {
            name: updatedItem.name,
            upc: updatedItem.upc ?? null,
            categoryFullPath: updatedItem.categoryFullPath,
            previousQuantity: existingItem.quantity ?? updatedItem.quantity,
            newQuantity: updatedItem.quantity,
            lowStockThreshold: updatedItem.lowStockThreshold,
            baseUnit: updatedItem.baseUnit,
            status: transition,
          };
        }

        return formatItem(updatedItem, finalUnits);
      }

      // When `units` is NOT provided, update scalar item fields and keep base unit in sync
      if (input.upc !== undefined) {
        const normalizedUpc = input.upc?.trim() || null;
        if (normalizedUpc) {
          await assertBarcodeAvailable(tx, normalizedUpc, { excludeItemId: id });
        }
        updates.upc = normalizedUpc;
      }
      if (input.baseUnit !== undefined) {
        updates.baseUnit = input.baseUnit.trim() || 'pcs';
      }
      if (input.costPrice !== undefined) updates.costPrice = input.costPrice.toFixed(4);
      if (input.sellingPrice !== undefined) updates.sellingPrice = input.sellingPrice.toFixed(4);

      const [updatedItem] = await tx
        .update(items)
        .set(updates)
        .where(eq(items.id, id))
        .returning();

      const baseUnitRow = existingUnits.find((u) => u.isBaseUnit);
      if (baseUnitRow) {
        const baseUpdates: Partial<typeof itemUnits.$inferInsert> = { updatedAt: new Date() };
        if (input.baseUnit !== undefined) baseUpdates.unitName = updatedItem.baseUnit;
        if (input.upc !== undefined) baseUpdates.barcode = updatedItem.upc;
        if (input.costPrice !== undefined) baseUpdates.costPrice = updatedItem.costPrice;
        if (input.sellingPrice !== undefined) baseUpdates.sellingPrice = updatedItem.sellingPrice;

        if (Object.keys(baseUpdates).length > 1) {
          await tx
            .update(itemUnits)
            .set(baseUpdates)
            .where(eq(itemUnits.id, baseUnitRow.id));
        }
      } else {
        await tx.insert(itemUnits).values({
          itemId: updatedItem.id,
          unitName: updatedItem.baseUnit,
          conversionFactor: 1,
          barcode: updatedItem.upc,
          costPrice: updatedItem.costPrice,
          sellingPrice: updatedItem.sellingPrice,
          isBaseUnit: true,
          isDefaultSale: true,
          isDefaultReceive: true,
        });
      }

      const refreshedUnits = await tx
        .select()
        .from(itemUnits)
        .where(eq(itemUnits.itemId, id));

      const transition = getStockAlertTransition({
        previousQuantity: existingItem.quantity,
        newQuantity: updatedItem.quantity,
        lowStockThreshold: updatedItem.lowStockThreshold,
      });
      if (transition && updatedItem.quantity !== null) {
        stockAlert = {
          name: updatedItem.name,
          upc: updatedItem.upc ?? null,
          categoryFullPath: updatedItem.categoryFullPath,
          previousQuantity: existingItem.quantity ?? updatedItem.quantity,
          newQuantity: updatedItem.quantity,
          lowStockThreshold: updatedItem.lowStockThreshold,
          baseUnit: updatedItem.baseUnit,
          status: transition,
        };
      }

      return formatItem(updatedItem, refreshedUnits);
    });

    if (stockAlert) {
      void telegramService.notifyStockTransitions([stockAlert], {
        source: 'item_update',
      });
    }

    await unitsService.ensureUnitExists(updatedResult.baseUnit).catch(() => {});

    return updatedResult;
  },

  async addUnit(itemId: string, input: Omit<ItemUnitInput, 'id'>) {
    return db.transaction(async (tx) => {
      const item = await tx.query.items.findFirst({ where: eq(items.id, itemId) });
      if (!item) {
        throw new NotFoundError('Item not found');
      }

      const unitName = input.unitName.trim();
      if (!unitName) {
        throw new BadRequestError('Unit name cannot be empty');
      }
      if (input.isBaseUnit) {
        throw new BadRequestError('Cannot add a second base unit. Update the existing base unit instead.');
      }

      const barcode = input.barcode?.trim() || null;
      if (barcode) {
        await assertBarcodeAvailable(tx, barcode);
      }

      const existingUnits = await tx
        .select()
        .from(itemUnits)
        .where(eq(itemUnits.itemId, itemId));
      if (existingUnits.some((u) => u.unitName.toLowerCase() === unitName.toLowerCase())) {
        throw new ConflictError(`Unit "${unitName}" already exists for this item`);
      }

      if (input.isDefaultSale) {
        await tx
          .update(itemUnits)
          .set({ isDefaultSale: false, updatedAt: new Date() })
          .where(eq(itemUnits.itemId, itemId));
      }
      if (input.isDefaultReceive) {
        await tx
          .update(itemUnits)
          .set({ isDefaultReceive: false, updatedAt: new Date() })
          .where(eq(itemUnits.itemId, itemId));
      }

      const [createdUnit] = await tx
        .insert(itemUnits)
        .values({
          itemId,
          unitName,
          conversionFactor: input.conversionFactor,
          barcode,
          costPrice: input.costPrice.toFixed(4),
          sellingPrice: input.sellingPrice.toFixed(4),
          isBaseUnit: false,
          isDefaultSale: Boolean(input.isDefaultSale),
          isDefaultReceive: Boolean(input.isDefaultReceive),
        })
        .returning();

      return formatItemUnit(createdUnit);
    });
  },

  async updateUnit(
    itemId: string,
    unitId: string,
    input: Partial<Omit<ItemUnitInput, 'id'>>,
  ) {
    return db.transaction(async (tx) => {
      const existing = await tx.query.itemUnits.findFirst({
        where: and(eq(itemUnits.id, unitId), eq(itemUnits.itemId, itemId)),
      });
      if (!existing) {
        throw new NotFoundError('Item unit not found');
      }

      if (existing.isBaseUnit && input.conversionFactor !== undefined && input.conversionFactor !== 1) {
        throw new BadRequestError('Base unit conversionFactor must remain 1');
      }

      const updates: Partial<typeof itemUnits.$inferInsert> = { updatedAt: new Date() };

      if (input.unitName !== undefined) {
        const trimmed = input.unitName.trim();
        if (!trimmed) throw new BadRequestError('Unit name cannot be empty');
        const duplicate = await tx.query.itemUnits.findFirst({
          where: and(
            eq(itemUnits.itemId, itemId),
            eq(itemUnits.unitName, trimmed),
            ne(itemUnits.id, unitId),
          ),
        });
        if (duplicate) {
          throw new ConflictError(`Unit "${trimmed}" already exists for this item`);
        }
        updates.unitName = trimmed;
      }

      if (input.conversionFactor !== undefined) {
        updates.conversionFactor = input.conversionFactor;
      }

      if (input.barcode !== undefined) {
        const barcode = input.barcode?.trim() || null;
        if (barcode) {
          await assertBarcodeAvailable(tx, barcode, {
            excludeUnitId: unitId,
            ...(existing.isBaseUnit ? { excludeItemId: itemId } : {}),
          });
        }
        updates.barcode = barcode;
      }

      if (input.costPrice !== undefined) updates.costPrice = input.costPrice.toFixed(4);
      if (input.sellingPrice !== undefined) updates.sellingPrice = input.sellingPrice.toFixed(4);

      if (input.isDefaultSale === true) {
        await tx
          .update(itemUnits)
          .set({ isDefaultSale: false, updatedAt: new Date() })
          .where(and(eq(itemUnits.itemId, itemId), ne(itemUnits.id, unitId)));
        updates.isDefaultSale = true;
      } else if (input.isDefaultSale === false) {
        updates.isDefaultSale = false;
      }

      if (input.isDefaultReceive === true) {
        await tx
          .update(itemUnits)
          .set({ isDefaultReceive: false, updatedAt: new Date() })
          .where(and(eq(itemUnits.itemId, itemId), ne(itemUnits.id, unitId)));
        updates.isDefaultReceive = true;
      } else if (input.isDefaultReceive === false) {
        updates.isDefaultReceive = false;
      }

      const [updated] = await tx
        .update(itemUnits)
        .set(updates)
        .where(eq(itemUnits.id, unitId))
        .returning();

      // Keep parent item fields synced when editing the base unit
      if (existing.isBaseUnit) {
        const itemUpdates: Partial<typeof items.$inferInsert> = { updatedAt: new Date() };
        if (updates.unitName !== undefined) itemUpdates.baseUnit = updates.unitName;
        if (updates.barcode !== undefined) itemUpdates.upc = updates.barcode;
        if (updates.costPrice !== undefined) itemUpdates.costPrice = updates.costPrice;
        if (updates.sellingPrice !== undefined) itemUpdates.sellingPrice = updates.sellingPrice;
        if (Object.keys(itemUpdates).length > 1) {
          await tx.update(items).set(itemUpdates).where(eq(items.id, itemId));
        }
      }

      return formatItemUnit(updated);
    });
  },

  async removeUnit(itemId: string, unitId: string) {
    return db.transaction(async (tx) => {
      const existing = await tx.query.itemUnits.findFirst({
        where: and(eq(itemUnits.id, unitId), eq(itemUnits.itemId, itemId)),
      });
      if (!existing) {
        throw new NotFoundError('Item unit not found');
      }
      if (existing.isBaseUnit) {
        throw new BadRequestError('Cannot delete the base unit of an item');
      }

      await tx.delete(itemUnits).where(eq(itemUnits.id, unitId));

      // Reassign defaults to the base unit if the deleted unit was a default
      if (existing.isDefaultSale || existing.isDefaultReceive) {
        const baseUnit = await tx.query.itemUnits.findFirst({
          where: and(eq(itemUnits.itemId, itemId), eq(itemUnits.isBaseUnit, true)),
        });
        if (baseUnit) {
          await tx
            .update(itemUnits)
            .set({
              ...(existing.isDefaultSale ? { isDefaultSale: true } : {}),
              ...(existing.isDefaultReceive ? { isDefaultReceive: true } : {}),
              updatedAt: new Date(),
            })
            .where(eq(itemUnits.id, baseUnit.id));
        }
      }

      return { id: unitId, itemId };
    });
  },

  async duplicate(id: string) {
    return db.transaction(async (tx) => {
      const original = await tx.query.items.findFirst({
        where: eq(items.id, id),
      });
      if (!original) {
        throw new NotFoundError('Item not found');
      }

      const originalUnits = await tx
        .select()
        .from(itemUnits)
        .where(eq(itemUnits.itemId, id));

      const [copied] = await tx
        .insert(items)
        .values({
          name: `${original.name} (Copy)`,
          upc: null,
          categoryFullPath: original.categoryFullPath,
          baseUnit: original.baseUnit,
          costPrice: original.costPrice,
          sellingPrice: original.sellingPrice,
          quantity: original.quantity,
          lowStockThreshold: original.lowStockThreshold,
          imageUrl: original.imageUrl,
          isKit: original.isKit,
          needsReview: original.needsReview,
          notes: original.notes,
        })
        .returning();

      const copiedUnits =
        originalUnits.length > 0
          ? await tx
              .insert(itemUnits)
              .values(
                originalUnits.map((u) => ({
                  itemId: copied.id,
                  unitName: u.unitName,
                  conversionFactor: u.conversionFactor,
                  barcode: null,
                  costPrice: u.costPrice,
                  sellingPrice: u.sellingPrice,
                  isBaseUnit: u.isBaseUnit,
                  isDefaultSale: u.isDefaultSale,
                  isDefaultReceive: u.isDefaultReceive,
                })),
              )
              .returning()
          : await tx
              .insert(itemUnits)
              .values({
                itemId: copied.id,
                unitName: copied.baseUnit,
                conversionFactor: 1,
                barcode: null,
                costPrice: copied.costPrice,
                sellingPrice: copied.sellingPrice,
                isBaseUnit: true,
                isDefaultSale: true,
                isDefaultReceive: true,
              })
              .returning();

      return formatItem(copied, copiedUnits);
    });
  },

  async remove(id: string) {
    const [deleted] = await db.delete(items).where(eq(items.id, id)).returning();
    if (!deleted) {
      throw new NotFoundError('Item not found');
    }
    return deleted;
  },

  async bulkRemove(ids: string[]) {
    const deleted = await db
      .delete(items)
      .where(inArray(items.id, ids))
      .returning({ id: items.id });
    return { deletedCount: deleted.length, ids: deleted.map((d) => d.id) };
  },

  async matchImport(input: {
    supplierId?: string | null;
    rows: Array<{
      rowKey: string;
      upc?: string | null;
      name: string;
      costPrice?: number;
    }>;
  }) {
    const [allItems, allUnits, supplierAliases] = await Promise.all([
      db.select().from(items),
      db
        .select({
          itemId: itemUnits.itemId,
          barcode: itemUnits.barcode,
        })
        .from(itemUnits),
      input.supplierId
        ? db
            .select()
            .from(supplierItemCodes)
            .where(eq(supplierItemCodes.supplierId, input.supplierId))
        : Promise.resolve([]),
    ]);

    const itemById = new Map<string, Item>(allItems.map((i) => [i.id, i]));
    const itemByUpc = new Map<string, Item>();
    const itemByNormName = new Map<string, Item>();

    for (const item of allItems) {
      if (item.upc?.trim()) {
        itemByUpc.set(item.upc.trim().toLowerCase(), item);
      }
      const normName = normalizeMatchText(item.name);
      if (normName && !itemByNormName.has(normName)) {
        itemByNormName.set(normName, item);
      }
    }

    for (const unit of allUnits) {
      if (unit.barcode?.trim()) {
        const key = unit.barcode.trim().toLowerCase();
        const item = itemById.get(unit.itemId);
        if (item && !itemByUpc.has(key)) {
          itemByUpc.set(key, item);
        }
      }
    }

    const aliasBySku = new Map<string, Item>();
    const aliasByNormName = new Map<string, Item>();
    for (const alias of supplierAliases) {
      const item = itemById.get(alias.itemId);
      if (!item) continue;
      if (alias.supplierSku?.trim()) {
        aliasBySku.set(alias.supplierSku.trim().toLowerCase(), item);
      }
      if (alias.supplierItemName?.trim()) {
        aliasByNormName.set(normalizeMatchText(alias.supplierItemName), item);
      }
    }

    const formatCandidate = (item: Item, confidence: number, incomingCost?: number) => {
      const existingCost = Number(item.costPrice);
      const costDiff =
        incomingCost !== undefined && incomingCost > 0
          ? Math.round((incomingCost - existingCost + Number.EPSILON) * 100) / 100
          : 0;
      return {
        id: item.id,
        name: item.name,
        upc: item.upc ?? null,
        baseUnit: item.baseUnit,
        costPrice: existingCost,
        sellingPrice: Number(item.sellingPrice),
        quantity: item.quantity,
        confidence,
        costDiff,
      };
    };

    const matches = input.rows.map((row) => {
      const skuKey = row.upc?.trim().toLowerCase() || '';
      const normName = normalizeMatchText(row.name);

      // 1. Supplier alias match (highest priority)
      const aliasItem =
        (skuKey ? aliasBySku.get(skuKey) : undefined) ??
        (normName ? aliasByNormName.get(normName) : undefined);
      if (aliasItem) {
        return {
          rowKey: row.rowKey,
          matchType: 'supplier_alias' as const,
          matchedItem: formatCandidate(aliasItem, 100, row.costPrice),
          suggestions: [],
        };
      }

      // 2. Exact UPC / SKU / barcode match
      if (skuKey) {
        const byUpc = itemByUpc.get(skuKey);
        if (byUpc) {
          return {
            rowKey: row.rowKey,
            matchType: 'exact_upc' as const,
            matchedItem: formatCandidate(byUpc, 100, row.costPrice),
            suggestions: [],
          };
        }
      }

      // 3. Exact normalized name match
      if (normName) {
        const byName = itemByNormName.get(normName);
        if (byName) {
          return {
            rowKey: row.rowKey,
            matchType: 'exact_name' as const,
            matchedItem: formatCandidate(byName, 95, row.costPrice),
            suggestions: [],
          };
        }
      }

      // 4. Fuzzy / part-code similarity suggestions
      const scored: Array<{ item: Item; score: number }> = [];
      for (const candidate of allItems) {
        const score = scoreItemSimilarity(row.name, candidate.name);
        if (score >= 45) {
          scored.push({ item: candidate, score });
        }
      }
      scored.sort((a, b) => b.score - a.score);
      const topSuggestions = scored
        .slice(0, 3)
        .map((s) => formatCandidate(s.item, s.score, row.costPrice));

      return {
        rowKey: row.rowKey,
        matchType: topSuggestions.length > 0 ? ('suggested' as const) : ('none' as const),
        matchedItem: null,
        suggestions: topSuggestions,
      };
    });

    return { matches };
  },

  async bulkImport(input: {
    supplierId?: string | null;
    mode?: 'create_only' | 'upsert_by_upc' | 'upsert_by_name';
    stockMode?: 'add_stock' | 'replace_stock' | 'keep_stock';
    autoGenerateUpc?: boolean;
    defaultCategory?: string;
    defaultBaseUnit?: string;
    items: Array<{
      sourceNo?: string | null;
      matchedItemId?: string | null;
      supplierSku?: string | null;
      supplierItemName?: string | null;
      name: string;
      upc?: string | null;
      categoryFullPath?: string;
      baseUnit?: string;
      costPrice?: number;
      sellingPrice?: number;
      quantity?: number | null;
      lowStockThreshold?: number;
      needsReview?: boolean;
      notes?: string | null;
    }>;
  }) {
    const mode = input.mode ?? 'create_only';
    const stockMode = input.stockMode ?? 'add_stock';
    const autoGenerateUpc = input.autoGenerateUpc ?? false;
    const defaultCategory = input.defaultCategory?.trim() || 'General';
    const defaultBaseUnit = input.defaultBaseUnit?.trim() || 'pcs';

    const results: Array<{
      index: number;
      sourceNo: string | null;
      name: string;
      status: 'created' | 'updated' | 'skipped' | 'failed';
      itemId?: string;
      upc?: string | null;
      error?: string;
    }> = [];

    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < input.items.length; i += 1) {
      const row = input.items[i]!;
      const name = row.name.trim();
      const rawUpc = row.upc?.trim() || null;
      const categoryFullPath = row.categoryFullPath?.trim() || defaultCategory;
      const baseUnit = row.baseUnit?.trim() || defaultBaseUnit;
      const costPrice = row.costPrice ?? 0;
      const sellingPrice = row.sellingPrice ?? 0;
      const quantity = row.quantity === undefined ? null : row.quantity;
      const notes = row.notes?.trim() || null;
      const needsReview = row.needsReview ?? false;

      try {
        let existing: Item | undefined;
        if (row.matchedItemId) {
          existing = await db.query.items.findFirst({
            where: eq(items.id, row.matchedItemId),
          });
        } else if (mode === 'upsert_by_upc' && rawUpc) {
          existing = await db.query.items.findFirst({
            where: eq(items.upc, rawUpc),
          });
        } else if (mode === 'upsert_by_name') {
          existing = await db.query.items.findFirst({
            where: ilike(items.name, name),
          });
        }

        if (existing) {
          let nextQuantity = existing.quantity;
          if (quantity !== null) {
            if (stockMode === 'add_stock') {
              nextQuantity = (existing.quantity ?? 0) + quantity;
            } else if (stockMode === 'replace_stock') {
              nextQuantity = quantity;
            }
          }

          const updated = await itemsService.update(existing.id, {
            name: row.matchedItemId ? existing.name : name,
            categoryFullPath: row.matchedItemId ? existing.categoryFullPath : categoryFullPath,
            baseUnit: row.matchedItemId ? existing.baseUnit : baseUnit,
            costPrice: costPrice > 0 ? costPrice : Number(existing.costPrice),
            sellingPrice: sellingPrice > 0 ? sellingPrice : Number(existing.sellingPrice),
            quantity: nextQuantity,
            needsReview: needsReview || existing.needsReview,
            notes: notes ?? existing.notes,
          });

          if (input.supplierId) {
            await upsertSupplierItemAlias(db, {
              supplierId: input.supplierId,
              itemId: updated.id,
              supplierSku: row.supplierSku ?? rawUpc,
              supplierItemName: row.supplierItemName ?? name,
              lastCostPrice: costPrice > 0 ? costPrice : undefined,
            });
          }

          updatedCount += 1;
          results.push({
            index: i,
            sourceNo: row.sourceNo ?? null,
            name: updated.name,
            status: 'updated',
            itemId: updated.id,
            upc: updated.upc,
          });
          continue;
        }

        let effectiveUpc = rawUpc;
        if (!effectiveUpc && autoGenerateUpc) {
          const generated = await itemsService.generateUniqueUpc();
          effectiveUpc = generated.upc;
        }

        const created = await itemsService.create({
          name,
          upc: effectiveUpc,
          categoryFullPath,
          baseUnit,
          costPrice,
          sellingPrice,
          quantity,
          lowStockThreshold: row.lowStockThreshold,
          needsReview,
          notes,
        });

        if (input.supplierId) {
          await upsertSupplierItemAlias(db, {
            supplierId: input.supplierId,
            itemId: created.id,
            supplierSku: row.supplierSku ?? rawUpc,
            supplierItemName: row.supplierItemName ?? name,
            lastCostPrice: costPrice > 0 ? costPrice : undefined,
          });
        }

        createdCount += 1;
        results.push({
          index: i,
          sourceNo: row.sourceNo ?? null,
          name: created.name,
          status: 'created',
          itemId: created.id,
          upc: created.upc,
        });
      } catch (err) {
        failedCount += 1;
        results.push({
          index: i,
          sourceNo: row.sourceNo ?? null,
          name,
          status: 'failed',
          error: err instanceof Error ? err.message : 'Failed to import row',
        });
      }
    }

    return {
      summary: {
        total: input.items.length,
        created: createdCount,
        updated: updatedCount,
        skipped: skippedCount,
        failed: failedCount,
      },
      results,
    };
  },
};
