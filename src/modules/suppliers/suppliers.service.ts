import { and, count, desc, eq, ilike, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { NotFoundError } from '@/common/errors/app-error';
import { parsePagination } from '@/common/utils/response';
import { db } from '@/db';
import {
  employees,
  items,
  type ReceivingLine,
  type ReceivingMode,
  receivingLines,
  receivings,
  type Supplier,
  supplierItemCodes,
  suppliers,
} from '@/db/schema';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function safeBaseUnitCost(unitCost: number, conversionFactor: number): number {
  const factor = conversionFactor > 0 ? conversionFactor : 1;
  return round2(unitCost / factor);
}

export function formatSupplier(s: Supplier) {
  return {
    id: s.id,
    personId: s.personId,
    companyName: s.companyName,
    contactName: s.contactName ?? null,
    email: s.email ?? null,
    phoneNumber: s.phoneNumber ?? null,
    accountNumber: s.accountNumber ?? null,
    location: s.location,
    address: s.address ?? null,
    balance: Number(s.balance),
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

export const suppliersService = {
  async list(filters: { page?: number; limit?: number; search?: string; location?: string }) {
    const { page, limit, offset } = parsePagination(filters.page ?? 1, filters.limit ?? 8);

    const conditions = [];
    const term = filters.search?.trim();
    if (term) {
      conditions.push(
        or(
          ilike(suppliers.companyName, `%${term}%`),
          ilike(suppliers.contactName, `%${term}%`),
          ilike(suppliers.email, `%${term}%`),
          ilike(suppliers.phoneNumber, `%${term}%`),
          ilike(suppliers.accountNumber, `%${term}%`),
          sql`CAST(${suppliers.personId} AS TEXT) ILIKE ${`%${term}%`}`,
        ),
      );
    }

    if (filters.location?.trim()) {
      conditions.push(eq(suppliers.location, filters.location.trim()));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, [{ total }]] = await Promise.all([
      db
        .select()
        .from(suppliers)
        .where(where)
        .orderBy(desc(suppliers.createdAt))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() }).from(suppliers).where(where),
    ]);

    return {
      items: rows.map(formatSupplier),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async getById(id: string) {
    const supplier = await db.query.suppliers.findFirst({
      where: eq(suppliers.id, id),
    });
    if (!supplier) {
      throw new NotFoundError('Supplier not found');
    }
    return formatSupplier(supplier);
  },

  async create(input: {
    companyName: string;
    contactName?: string | null;
    email?: string | null;
    phoneNumber?: string | null;
    accountNumber?: string | null;
    location?: string;
    address?: string | null;
    balance?: number;
  }) {
    const [created] = await db
      .insert(suppliers)
      .values({
        companyName: input.companyName.trim(),
        contactName: input.contactName?.trim() || null,
        email: input.email?.trim().toLowerCase() || null,
        phoneNumber: input.phoneNumber?.trim() || null,
        accountNumber: input.accountNumber?.trim() || null,
        location: input.location?.trim() || 'Phnom Penh',
        address: input.address?.trim() || null,
        balance: (input.balance ?? 0).toFixed(2),
      })
      .returning();

    return formatSupplier(created);
  },

  async update(
    id: string,
    input: {
      companyName?: string;
      contactName?: string | null;
      email?: string | null;
      phoneNumber?: string | null;
      accountNumber?: string | null;
      location?: string;
      address?: string | null;
      balance?: number;
    },
  ) {
    const updates: Partial<typeof suppliers.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (input.companyName !== undefined) updates.companyName = input.companyName.trim();
    if (input.contactName !== undefined) updates.contactName = input.contactName?.trim() || null;
    if (input.email !== undefined) updates.email = input.email?.trim().toLowerCase() || null;
    if (input.phoneNumber !== undefined) updates.phoneNumber = input.phoneNumber?.trim() || null;
    if (input.accountNumber !== undefined) {
      updates.accountNumber = input.accountNumber?.trim() || null;
    }
    if (input.location !== undefined) updates.location = input.location.trim();
    if (input.address !== undefined) updates.address = input.address?.trim() || null;
    if (input.balance !== undefined) updates.balance = input.balance.toFixed(2);

    const [updated] = await db
      .update(suppliers)
      .set(updates)
      .where(eq(suppliers.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError('Supplier not found');
    }
    return formatSupplier(updated);
  },

  async remove(id: string) {
    const [deleted] = await db.delete(suppliers).where(eq(suppliers.id, id)).returning();
    if (!deleted) {
      throw new NotFoundError('Supplier not found');
    }
    return deleted;
  },

  async bulkRemove(ids: string[]) {
    const deleted = await db
      .delete(suppliers)
      .where(inArray(suppliers.id, ids))
      .returning({ id: suppliers.id });
    return { deletedCount: deleted.length, ids: deleted.map((d) => d.id) };
  },

  async getHistory(
    supplierId: string,
    filters: { page?: number; limit?: number; mode?: ReceivingMode } = {},
  ) {
    const [supplier] = await db
      .select()
      .from(suppliers)
      .where(eq(suppliers.id, supplierId))
      .limit(1);
    if (!supplier) {
      throw new NotFoundError('Supplier not found');
    }

    const { page, limit, offset } = parsePagination(filters.page ?? 1, filters.limit ?? 10);
    const conditions = [eq(receivings.supplierId, supplierId)];
    if (filters.mode) {
      conditions.push(eq(receivings.mode, filters.mode));
    }
    const where = and(...conditions);

    const [recRows, [{ total }], allSupplierReceivings] = await Promise.all([
      db
        .select({
          receiving: receivings,
          employeeName: employees.name,
        })
        .from(receivings)
        .leftJoin(employees, eq(receivings.employeeId, employees.id))
        .where(where)
        .orderBy(desc(receivings.createdAt))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() }).from(receivings).where(where),
      db
        .select({
          id: receivings.id,
          mode: receivings.mode,
          totalUnits: receivings.totalUnits,
          totalCost: receivings.totalCost,
          createdAt: receivings.createdAt,
        })
        .from(receivings)
        .where(eq(receivings.supplierId, supplierId))
        .orderBy(desc(receivings.createdAt)),
    ]);

    const pageRecIds = recRows.map((r) => r.receiving.id);
    const receiveRecIds = allSupplierReceivings
      .filter((r) => r.mode === 'receive')
      .map((r) => r.id);

    const [pageLines, allReceiveLines] = await Promise.all([
      pageRecIds.length > 0
        ? db.select().from(receivingLines).where(inArray(receivingLines.receivingId, pageRecIds))
        : Promise.resolve([] as ReceivingLine[]),
      receiveRecIds.length > 0
        ? db
            .select({
              line: receivingLines,
              createdAt: receivings.createdAt,
              poNumber: receivings.poNumber,
              itemBaseUnit: items.baseUnit,
              itemUpc: items.upc,
              currentItemName: items.name,
            })
            .from(receivingLines)
            .innerJoin(receivings, eq(receivingLines.receivingId, receivings.id))
            .leftJoin(items, eq(receivingLines.itemId, items.id))
            .where(inArray(receivingLines.receivingId, receiveRecIds))
            .orderBy(desc(receivings.createdAt))
        : Promise.resolve([]),
    ]);

    const linesByRecId = new Map<string, ReceivingLine[]>();
    for (const line of pageLines) {
      const list = linesByRecId.get(line.receivingId) ?? [];
      list.push(line);
      linesByRecId.set(line.receivingId, list);
    }

    // Aggregate supplied items for this supplier
    const suppliedItemMap = new Map<
      string,
      {
        itemId: string;
        itemName: string;
        upc: string | null;
        baseUnit: string;
        lastUnitCost: number;
        lastUnitName: string;
        lastConversionFactor: number;
        lastBaseUnitCost: number;
        minBaseUnitCost: number;
        maxBaseUnitCost: number;
        baseCostSum: number;
        lineCount: number;
        totalBaseQty: number;
        orderIds: Set<string>;
        lastReceivedAt: Date;
        lastPoNumber: string;
      }
    >();

    for (const row of allReceiveLines) {
      if (!row.line.itemId) continue;
      const itemId = row.line.itemId;
      const unitCost = Number(row.line.unitCost);
      const conversionFactor = row.line.conversionFactor > 0 ? row.line.conversionFactor : 1;
      const baseCost = safeBaseUnitCost(unitCost, conversionFactor);

      const existing = suppliedItemMap.get(itemId);
      if (!existing) {
        // Because allReceiveLines is ordered by createdAt DESC, the first seen is the latest
        suppliedItemMap.set(itemId, {
          itemId,
          itemName: row.currentItemName ?? row.line.itemName,
          upc: row.itemUpc ?? row.line.upc ?? null,
          baseUnit: row.itemBaseUnit ?? 'pcs',
          lastUnitCost: unitCost,
          lastUnitName: row.line.unitName,
          lastConversionFactor: conversionFactor,
          lastBaseUnitCost: baseCost,
          minBaseUnitCost: baseCost,
          maxBaseUnitCost: baseCost,
          baseCostSum: baseCost,
          lineCount: 1,
          totalBaseQty: row.line.baseQuantity,
          orderIds: new Set([row.line.receivingId]),
          lastReceivedAt: row.createdAt,
          lastPoNumber: row.poNumber,
        });
      } else {
        existing.minBaseUnitCost = Math.min(existing.minBaseUnitCost, baseCost);
        existing.maxBaseUnitCost = Math.max(existing.maxBaseUnitCost, baseCost);
        existing.baseCostSum += baseCost;
        existing.lineCount += 1;
        existing.totalBaseQty += row.line.baseQuantity;
        existing.orderIds.add(row.line.receivingId);
      }
    }

    // Benchmark each supplied item against ALL suppliers' latest prices
    const suppliedItemIds = Array.from(suppliedItemMap.keys());
    const marketByItem = new Map<
      string,
      Map<string, { supplierId: string; supplierName: string; baseUnitCost: number }>
    >();

    if (suppliedItemIds.length > 0) {
      const [allMarketLines, aliasRows] = await Promise.all([
        db
          .select({
            itemId: receivingLines.itemId,
            supplierId: receivings.supplierId,
            supplierName: suppliers.companyName,
            unitCost: receivingLines.unitCost,
            conversionFactor: receivingLines.conversionFactor,
            createdAt: receivings.createdAt,
          })
          .from(receivingLines)
          .innerJoin(receivings, eq(receivingLines.receivingId, receivings.id))
          .innerJoin(suppliers, eq(receivings.supplierId, suppliers.id))
          .where(
            and(
              inArray(receivingLines.itemId, suppliedItemIds),
              eq(receivings.mode, 'receive'),
            ),
          )
          .orderBy(desc(receivings.createdAt)),
        db
          .select({
            itemId: supplierItemCodes.itemId,
            supplierId: supplierItemCodes.supplierId,
            supplierName: suppliers.companyName,
            lastCostPrice: supplierItemCodes.lastCostPrice,
          })
          .from(supplierItemCodes)
          .innerJoin(suppliers, eq(supplierItemCodes.supplierId, suppliers.id))
          .where(
            and(
              inArray(supplierItemCodes.itemId, suppliedItemIds),
              isNotNull(supplierItemCodes.lastCostPrice),
            ),
          ),
      ]);

      for (const row of allMarketLines) {
        if (!row.itemId) continue;
        let perSupplier = marketByItem.get(row.itemId);
        if (!perSupplier) {
          perSupplier = new Map();
          marketByItem.set(row.itemId, perSupplier);
        }
        // First row per supplier is the latest because of ORDER BY createdAt DESC
        if (!perSupplier.has(row.supplierId)) {
          perSupplier.set(row.supplierId, {
            supplierId: row.supplierId,
            supplierName: row.supplierName,
            baseUnitCost: safeBaseUnitCost(Number(row.unitCost), row.conversionFactor),
          });
        }
      }

      for (const alias of aliasRows) {
        if (!alias.lastCostPrice) continue;
        const cost = Number(alias.lastCostPrice);
        if (cost <= 0) continue;
        let perSupplier = marketByItem.get(alias.itemId);
        if (!perSupplier) {
          perSupplier = new Map();
          marketByItem.set(alias.itemId, perSupplier);
        }
        if (!perSupplier.has(alias.supplierId)) {
          perSupplier.set(alias.supplierId, {
            supplierId: alias.supplierId,
            supplierName: alias.supplierName,
            baseUnitCost: round2(cost),
          });
        }
      }
    }

    const suppliedItems = Array.from(suppliedItemMap.values()).map((entry) => {
      const marketMap = marketByItem.get(entry.itemId);
      const offers = marketMap ? Array.from(marketMap.values()) : [];
      offers.sort((a, b) => a.baseUnitCost - b.baseUnitCost);

      const best = offers[0] ?? {
        supplierId: supplier.id,
        supplierName: supplier.companyName,
        baseUnitCost: entry.lastBaseUnitCost,
      };
      const otherSuppliersCount = offers.filter((o) => o.supplierId !== supplier.id).length;
      const priceDiff = round2(entry.lastBaseUnitCost - best.baseUnitCost);
      const priceDiffPercent =
        best.baseUnitCost > 0
          ? round2(((entry.lastBaseUnitCost - best.baseUnitCost) / best.baseUnitCost) * 100)
          : 0;

      return {
        itemId: entry.itemId,
        itemName: entry.itemName,
        upc: entry.upc,
        baseUnit: entry.baseUnit,
        lastUnitCost: entry.lastUnitCost,
        lastUnitName: entry.lastUnitName,
        lastConversionFactor: entry.lastConversionFactor,
        lastBaseUnitCost: entry.lastBaseUnitCost,
        minBaseUnitCost: entry.minBaseUnitCost,
        maxBaseUnitCost: entry.maxBaseUnitCost,
        avgBaseUnitCost: round2(entry.baseCostSum / entry.lineCount),
        totalBaseQty: entry.totalBaseQty,
        orderCount: entry.orderIds.size,
        lastReceivedAt: entry.lastReceivedAt,
        lastPoNumber: entry.lastPoNumber,
        otherSuppliersCount,
        bestMarketBaseCost: best.baseUnitCost,
        bestSupplierId: best.supplierId,
        bestSupplierName: best.supplierName,
        isBestPrice: entry.lastBaseUnitCost <= best.baseUnitCost,
        priceDiff,
        priceDiffPercent,
      };
    });

    let receiveOrders = 0;
    let returnOrders = 0;
    let totalPurchased = 0;
    let totalReturned = 0;
    let totalUnitsReceived = 0;

    for (const r of allSupplierReceivings) {
      if (r.mode === 'receive') {
        receiveOrders += 1;
        totalPurchased = round2(totalPurchased + Number(r.totalCost));
        totalUnitsReceived += r.totalUnits;
      } else {
        returnOrders += 1;
        totalReturned = round2(totalReturned + Number(r.totalCost));
      }
    }

    return {
      supplier: formatSupplier(supplier),
      summary: {
        totalOrders: allSupplierReceivings.length,
        receiveOrders,
        returnOrders,
        totalPurchased,
        totalReturned,
        netSpent: round2(totalPurchased - totalReturned),
        totalUnitsReceived,
        distinctItemsCount: suppliedItems.length,
        lastOrderAt: allSupplierReceivings[0]?.createdAt ?? null,
      },
      receivings: recRows.map(({ receiving, employeeName }) => ({
        id: receiving.id,
        poNumber: receiving.poNumber,
        mode: receiving.mode,
        employeeId: receiving.employeeId,
        employeeName: employeeName ?? null,
        location: receiving.location,
        paymentType: receiving.paymentType,
        notes: receiving.notes ?? null,
        totalUnits: receiving.totalUnits,
        totalCost: Number(receiving.totalCost),
        createdAt: receiving.createdAt,
        lines: (linesByRecId.get(receiving.id) ?? []).map((line) => ({
          id: line.id,
          itemId: line.itemId,
          itemName: line.itemName,
          unitName: line.unitName,
          conversionFactor: line.conversionFactor,
          upc: line.upc ?? null,
          unitCost: Number(line.unitCost),
          baseUnitCost: safeBaseUnitCost(Number(line.unitCost), line.conversionFactor),
          quantity: line.quantity,
          baseQuantity: line.baseQuantity,
          lineTotal: Number(line.lineTotal),
        })),
      })),
      suppliedItems,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async getPriceComparison(filters: {
    page?: number;
    limit?: number;
    search?: string;
    supplierId?: string;
    onlyMultiSupplier?: boolean | string;
  }) {
    const { page, limit, offset } = parsePagination(filters.page ?? 1, filters.limit ?? 20);
    const onlyMulti =
      filters.onlyMultiSupplier === true || filters.onlyMultiSupplier === 'true';
    const searchTerm = filters.search?.trim().toLowerCase() || '';

    const [receiveRows, aliasRows] = await Promise.all([
      db
        .select({
          itemId: receivingLines.itemId,
          itemName: items.name,
          lineItemName: receivingLines.itemName,
          upc: items.upc,
          lineUpc: receivingLines.upc,
          categoryFullPath: items.categoryFullPath,
          baseUnit: items.baseUnit,
          currentCostPrice: items.costPrice,
          sellingPrice: items.sellingPrice,
          supplierId: receivings.supplierId,
          supplierName: suppliers.companyName,
          supplierLocation: suppliers.location,
          supplierPhone: suppliers.phoneNumber,
          unitCost: receivingLines.unitCost,
          unitName: receivingLines.unitName,
          conversionFactor: receivingLines.conversionFactor,
          baseQuantity: receivingLines.baseQuantity,
          receivingId: receivingLines.receivingId,
          poNumber: receivings.poNumber,
          createdAt: receivings.createdAt,
        })
        .from(receivingLines)
        .innerJoin(receivings, eq(receivingLines.receivingId, receivings.id))
        .innerJoin(suppliers, eq(receivings.supplierId, suppliers.id))
        .innerJoin(items, eq(receivingLines.itemId, items.id))
        .where(and(eq(receivings.mode, 'receive'), isNotNull(receivingLines.itemId)))
        .orderBy(desc(receivings.createdAt)),
      db
        .select({
          itemId: supplierItemCodes.itemId,
          itemName: items.name,
          upc: items.upc,
          categoryFullPath: items.categoryFullPath,
          baseUnit: items.baseUnit,
          currentCostPrice: items.costPrice,
          sellingPrice: items.sellingPrice,
          supplierId: supplierItemCodes.supplierId,
          supplierName: suppliers.companyName,
          supplierLocation: suppliers.location,
          supplierPhone: suppliers.phoneNumber,
          lastCostPrice: supplierItemCodes.lastCostPrice,
          updatedAt: supplierItemCodes.updatedAt,
        })
        .from(supplierItemCodes)
        .innerJoin(suppliers, eq(supplierItemCodes.supplierId, suppliers.id))
        .innerJoin(items, eq(supplierItemCodes.itemId, items.id))
        .where(isNotNull(supplierItemCodes.lastCostPrice)),
    ]);

    type SupplierOfferAcc = {
      supplierId: string;
      supplierName: string;
      location: string;
      phoneNumber: string | null;
      lastUnitCost: number;
      lastUnitName: string;
      conversionFactor: number;
      lastBaseUnitCost: number;
      minBaseUnitCost: number;
      maxBaseUnitCost: number;
      baseCostSum: number;
      lineCount: number;
      totalBaseQty: number;
      orderIds: Set<string>;
      lastReceivedAt: Date;
      lastPoNumber: string | null;
    };

    type ItemComparisonAcc = {
      itemId: string;
      itemName: string;
      upc: string | null;
      categoryFullPath: string;
      baseUnit: string;
      currentCostPrice: number;
      sellingPrice: number;
      offers: Map<string, SupplierOfferAcc>;
    };

    const itemMap = new Map<string, ItemComparisonAcc>();

    for (const row of receiveRows) {
      if (!row.itemId) continue;
      let itemAcc = itemMap.get(row.itemId);
      if (!itemAcc) {
        itemAcc = {
          itemId: row.itemId,
          itemName: row.itemName,
          upc: row.upc ?? row.lineUpc ?? null,
          categoryFullPath: row.categoryFullPath,
          baseUnit: row.baseUnit,
          currentCostPrice: Number(row.currentCostPrice),
          sellingPrice: Number(row.sellingPrice),
          offers: new Map(),
        };
        itemMap.set(row.itemId, itemAcc);
      }

      const unitCost = Number(row.unitCost);
      const conversionFactor = row.conversionFactor > 0 ? row.conversionFactor : 1;
      const baseCost = safeBaseUnitCost(unitCost, conversionFactor);

      const existing = itemAcc.offers.get(row.supplierId);
      if (!existing) {
        // First row per (item, supplier) is the latest due to ORDER BY createdAt DESC
        itemAcc.offers.set(row.supplierId, {
          supplierId: row.supplierId,
          supplierName: row.supplierName,
          location: row.supplierLocation,
          phoneNumber: row.supplierPhone ?? null,
          lastUnitCost: unitCost,
          lastUnitName: row.unitName,
          conversionFactor,
          lastBaseUnitCost: baseCost,
          minBaseUnitCost: baseCost,
          maxBaseUnitCost: baseCost,
          baseCostSum: baseCost,
          lineCount: 1,
          totalBaseQty: row.baseQuantity,
          orderIds: new Set([row.receivingId]),
          lastReceivedAt: row.createdAt,
          lastPoNumber: row.poNumber,
        });
      } else {
        existing.minBaseUnitCost = Math.min(existing.minBaseUnitCost, baseCost);
        existing.maxBaseUnitCost = Math.max(existing.maxBaseUnitCost, baseCost);
        existing.baseCostSum += baseCost;
        existing.lineCount += 1;
        existing.totalBaseQty += row.baseQuantity;
        existing.orderIds.add(row.receivingId);
      }
    }

    // Merge supplier_item_codes aliases that don't yet have receiving history
    for (const alias of aliasRows) {
      if (!alias.lastCostPrice) continue;
      const cost = round2(Number(alias.lastCostPrice));
      if (cost <= 0) continue;

      let itemAcc = itemMap.get(alias.itemId);
      if (!itemAcc) {
        itemAcc = {
          itemId: alias.itemId,
          itemName: alias.itemName,
          upc: alias.upc ?? null,
          categoryFullPath: alias.categoryFullPath,
          baseUnit: alias.baseUnit,
          currentCostPrice: Number(alias.currentCostPrice),
          sellingPrice: Number(alias.sellingPrice),
          offers: new Map(),
        };
        itemMap.set(alias.itemId, itemAcc);
      }

      if (!itemAcc.offers.has(alias.supplierId)) {
        itemAcc.offers.set(alias.supplierId, {
          supplierId: alias.supplierId,
          supplierName: alias.supplierName,
          location: alias.supplierLocation,
          phoneNumber: alias.supplierPhone ?? null,
          lastUnitCost: cost,
          lastUnitName: alias.baseUnit,
          conversionFactor: 1,
          lastBaseUnitCost: cost,
          minBaseUnitCost: cost,
          maxBaseUnitCost: cost,
          baseCostSum: cost,
          lineCount: 1,
          totalBaseQty: 0,
          orderIds: new Set(),
          lastReceivedAt: alias.updatedAt,
          lastPoNumber: null,
        });
      }
    }

    const allFormatted = Array.from(itemMap.values()).map((item) => {
      const sortedOffers = Array.from(item.offers.values()).sort(
        (a, b) => a.lastBaseUnitCost - b.lastBaseUnitCost,
      );
      const lowestBaseCost = sortedOffers[0]?.lastBaseUnitCost ?? 0;
      const highestBaseCost = sortedOffers[sortedOffers.length - 1]?.lastBaseUnitCost ?? 0;
      const priceSpread = round2(highestBaseCost - lowestBaseCost);
      const priceSpreadPercent =
        lowestBaseCost > 0
          ? round2(((highestBaseCost - lowestBaseCost) / lowestBaseCost) * 100)
          : 0;

      return {
        itemId: item.itemId,
        itemName: item.itemName,
        upc: item.upc,
        categoryFullPath: item.categoryFullPath,
        baseUnit: item.baseUnit,
        currentCostPrice: item.currentCostPrice,
        sellingPrice: item.sellingPrice,
        supplierCount: sortedOffers.length,
        lowestBaseCost,
        highestBaseCost,
        priceSpread,
        priceSpreadPercent,
        bestSupplierId: sortedOffers[0]?.supplierId ?? null,
        bestSupplierName: sortedOffers[0]?.supplierName ?? null,
        offers: sortedOffers.map((offer) => {
          const diffFromBest = round2(offer.lastBaseUnitCost - lowestBaseCost);
          const diffFromBestPercent =
            lowestBaseCost > 0
              ? round2(((offer.lastBaseUnitCost - lowestBaseCost) / lowestBaseCost) * 100)
              : 0;
          return {
            supplierId: offer.supplierId,
            supplierName: offer.supplierName,
            location: offer.location,
            phoneNumber: offer.phoneNumber,
            lastUnitCost: offer.lastUnitCost,
            lastUnitName: offer.lastUnitName,
            conversionFactor: offer.conversionFactor,
            lastBaseUnitCost: offer.lastBaseUnitCost,
            minBaseUnitCost: offer.minBaseUnitCost,
            maxBaseUnitCost: offer.maxBaseUnitCost,
            avgBaseUnitCost: round2(offer.baseCostSum / offer.lineCount),
            totalBaseQty: offer.totalBaseQty,
            orderCount: offer.orderIds.size,
            lastReceivedAt: offer.lastReceivedAt,
            lastPoNumber: offer.lastPoNumber,
            isBestPrice: offer.lastBaseUnitCost <= lowestBaseCost,
            diffFromBest,
            diffFromBestPercent,
          };
        }),
      };
    });

    // Compute global summary before pagination/search filtering
    const multiSupplierAll = allFormatted.filter((i) => i.supplierCount >= 2);
    const avgSavingsPercent =
      multiSupplierAll.length > 0
        ? round2(
            multiSupplierAll.reduce((acc, i) => acc + i.priceSpreadPercent, 0) /
              multiSupplierAll.length,
          )
        : 0;

    // Apply filters
    let filtered = allFormatted;
    if (filters.supplierId) {
      filtered = filtered.filter((item) =>
        item.offers.some((o) => o.supplierId === filters.supplierId),
      );
    }
    if (onlyMulti) {
      filtered = filtered.filter((item) => item.supplierCount >= 2);
    }
    if (searchTerm) {
      filtered = filtered.filter(
        (item) =>
          item.itemName.toLowerCase().includes(searchTerm) ||
          (item.upc && item.upc.toLowerCase().includes(searchTerm)) ||
          item.categoryFullPath.toLowerCase().includes(searchTerm),
      );
    }

    // Sort: multi-supplier items with largest price spread first, then by name
    filtered.sort((a, b) => {
      if (b.supplierCount !== a.supplierCount) return b.supplierCount - a.supplierCount;
      if (b.priceSpreadPercent !== a.priceSpreadPercent) {
        return b.priceSpreadPercent - a.priceSpreadPercent;
      }
      return a.itemName.localeCompare(b.itemName);
    });

    const total = filtered.length;
    const paged = filtered.slice(offset, offset + limit);

    return {
      summary: {
        totalTrackedItems: allFormatted.length,
        totalComparableItems: multiSupplierAll.length,
        avgSavingsPercent,
      },
      items: paged,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  },
};
