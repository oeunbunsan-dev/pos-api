import { and, count, desc, eq, ilike, inArray } from 'drizzle-orm';
import { BadRequestError, NotFoundError, UnauthorizedError } from '@/common/errors/app-error';
import { parsePagination } from '@/common/utils/response';
import { db } from '@/db';
import { upsertSupplierItemAlias } from '@/modules/items/items.service';
import {
  employees,
  type ItemUnit,
  items,
  itemUnits,
  type Receiving,
  type ReceivingLine,
  type ReceivingMode,
  type ReceivingPaymentType,
  receivingLines,
  receivings,
  suppliers,
} from '@/db/schema';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function formatReceivingLine(line: ReceivingLine) {
  return {
    id: line.id,
    receivingId: line.receivingId,
    itemId: line.itemId,
    itemUnitId: line.itemUnitId ?? null,
    itemName: line.itemName,
    unitName: line.unitName,
    sourceLineNo: line.sourceLineNo ?? null,
    conversionFactor: line.conversionFactor,
    upc: line.upc ?? null,
    unitCost: Number(line.unitCost),
    quantity: line.quantity,
    baseQuantity: line.baseQuantity,
    lineTotal: Number(line.lineTotal),
  };
}

function formatReceiving(
  rec: Receiving,
  opts: {
    supplierName?: string | null;
    employeeName?: string | null;
    lines?: ReceivingLine[];
  } = {},
) {
  return {
    id: rec.id,
    poNumber: rec.poNumber,
    mode: rec.mode,
    supplierId: rec.supplierId,
    supplierName: opts.supplierName ?? null,
    employeeId: rec.employeeId,
    employeeName: opts.employeeName ?? null,
    location: rec.location,
    paymentType: rec.paymentType,
    notes: rec.notes ?? null,
    totalUnits: rec.totalUnits,
    totalCost: Number(rec.totalCost),
    createdAt: rec.createdAt,
    ...(opts.lines !== undefined ? { lines: opts.lines.map(formatReceivingLine) } : {}),
  };
}

async function generatePoNumber(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  mode: ReceivingMode,
) {
  const year = new Date().getFullYear();
  const prefix = mode === 'return' ? `RET-${year}-` : `PO-${year}-`;
  const [latest] = await tx
    .select({ poNumber: receivings.poNumber })
    .from(receivings)
    .where(ilike(receivings.poNumber, `${prefix}%`))
    .orderBy(desc(receivings.poNumber))
    .limit(1);

  let nextSeq = 1;
  if (latest?.poNumber) {
    const parts = latest.poNumber.split('-');
    const lastNum = Number.parseInt(parts[parts.length - 1] ?? '0', 10);
    if (!Number.isNaN(lastNum)) {
      nextSeq = lastNum + 1;
    }
  }

  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

export const receivingsService = {
  async create(input: {
    mode: ReceivingMode;
    supplierId: string;
    employeeId: string;
    poNumber?: string;
    location?: string;
    paymentType: ReceivingPaymentType;
    notes?: string | null;
    lines: Array<{
      itemId?: string | null;
      itemUnitId?: string | null;
      sourceLineNo?: string | null;
      supplierSku?: string | null;
      supplierItemName?: string | null;
      newItem?: {
        name: string;
        upc?: string | null;
        categoryFullPath?: string;
        baseUnit?: string;
        sellingPrice?: number;
        needsReview?: boolean;
        notes?: string | null;
        autoGenerateUpc?: boolean;
      };
      unitCost: number;
      quantity: number;
    }>;
  }) {
    return db.transaction(async (tx) => {
      const [supplier] = await tx
        .select()
        .from(suppliers)
        .where(eq(suppliers.id, input.supplierId))
        .limit(1);
      if (!supplier) {
        throw new NotFoundError('Supplier not found');
      }

      const [employee] = await tx
        .select({ name: employees.name })
        .from(employees)
        .where(eq(employees.id, input.employeeId))
        .limit(1);
      if (!employee) {
        throw new UnauthorizedError('Employee session is no longer valid. Please log in again.');
      }

      // Resolve or create items for lines that supply `newItem` instead of `itemId`
      const resolvedLines: Array<{
        itemId: string;
        itemUnitId?: string | null;
        sourceLineNo?: string | null;
        supplierSku?: string | null;
        supplierItemName?: string | null;
        unitCost: number;
        quantity: number;
      }> = [];

      const createdByNameKey = new Map<string, string>();
      for (const line of input.lines) {
        if (line.itemId) {
          resolvedLines.push({
            itemId: line.itemId,
            itemUnitId: line.itemUnitId,
            sourceLineNo: line.sourceLineNo ?? null,
            supplierSku: line.supplierSku ?? null,
            supplierItemName: line.supplierItemName ?? null,
            unitCost: line.unitCost,
            quantity: line.quantity,
          });
          continue;
        }

        if (!line.newItem) {
          throw new BadRequestError('Each receiving line must provide either itemId or newItem');
        }
        if (input.mode !== 'receive') {
          throw new BadRequestError('Creating new items inline is only supported in receive mode');
        }

        const itemName = line.newItem.name.trim();
        const baseUnit = line.newItem.baseUnit?.trim() || 'pcs';
        const dedupeKey = `${itemName.toLowerCase()}::${round2(line.unitCost)}`;
        const alreadyCreatedId = createdByNameKey.get(dedupeKey);

        if (alreadyCreatedId) {
          resolvedLines.push({
            itemId: alreadyCreatedId,
            itemUnitId: null,
            sourceLineNo: line.sourceLineNo ?? null,
            supplierSku: line.supplierSku ?? line.newItem.upc ?? null,
            supplierItemName: line.supplierItemName ?? itemName,
            unitCost: line.unitCost,
            quantity: line.quantity,
          });
          continue;
        }

        let effectiveUpc = line.newItem.upc?.trim() || null;
        if (!effectiveUpc && line.newItem.autoGenerateUpc) {
          // Generate unique in-store EAN-13 inside transaction
          for (let attempt = 0; attempt < 10; attempt += 1) {
            let body = '20';
            for (let d = 0; d < 10; d += 1) {
              body += Math.floor(Math.random() * 10).toString();
            }
            let sum = 0;
            for (let d = 0; d < 12; d += 1) {
              const digit = Number(body[d]);
              sum += d % 2 === 0 ? digit : digit * 3;
            }
            const candidate = `${body}${(10 - (sum % 10)) % 10}`;
            const [exItem, exUnit] = await Promise.all([
              tx.query.items.findFirst({ where: eq(items.upc, candidate), columns: { id: true } }),
              tx.query.itemUnits.findFirst({
                where: eq(itemUnits.barcode, candidate),
                columns: { id: true },
              }),
            ]);
            if (!exItem && !exUnit) {
              effectiveUpc = candidate;
              break;
            }
          }
        }

        const unitCost = round2(line.unitCost);
        const sellingPrice = round2(line.newItem.sellingPrice ?? 0);

        const [createdItem] = await tx
          .insert(items)
          .values({
            name: itemName,
            upc: effectiveUpc,
            categoryFullPath: line.newItem.categoryFullPath?.trim() || 'General',
            baseUnit,
            costPrice: unitCost.toFixed(2),
            sellingPrice: sellingPrice.toFixed(2),
            quantity: 0,
            needsReview: line.newItem.needsReview ?? false,
            notes: line.newItem.notes?.trim() || null,
          })
          .returning();

        await tx.insert(itemUnits).values({
          itemId: createdItem.id,
          unitName: baseUnit,
          conversionFactor: 1,
          barcode: effectiveUpc,
          costPrice: unitCost.toFixed(2),
          sellingPrice: sellingPrice.toFixed(2),
          isBaseUnit: true,
          isDefaultSale: true,
          isDefaultReceive: true,
        });

        createdByNameKey.set(dedupeKey, createdItem.id);
        resolvedLines.push({
          itemId: createdItem.id,
          itemUnitId: null,
          sourceLineNo: line.sourceLineNo ?? null,
          supplierSku: line.supplierSku ?? line.newItem.upc ?? null,
          supplierItemName: line.supplierItemName ?? itemName,
          unitCost: line.unitCost,
          quantity: line.quantity,
        });
      }

      const uniqueItemIds = Array.from(new Set(resolvedLines.map((l) => l.itemId)));
      const [itemRows, unitRows] = await Promise.all([
        tx.select().from(items).where(inArray(items.id, uniqueItemIds)),
        tx.select().from(itemUnits).where(inArray(itemUnits.itemId, uniqueItemIds)),
      ]);
      const itemMap = new Map(itemRows.map((i) => [i.id, i]));
      const unitById = new Map(unitRows.map((u) => [u.id, u]));
      const baseUnitByItemId = new Map<string, ItemUnit>();
      for (const unit of unitRows) {
        if (unit.isBaseUnit) {
          baseUnitByItemId.set(unit.itemId, unit);
        }
      }

      for (const itemId of uniqueItemIds) {
        if (!itemMap.has(itemId)) {
          throw new NotFoundError(`Item not found: ${itemId}`);
        }
      }

      let totalUnits = 0;
      let totalCost = 0;

      // Track running base-unit quantity in case the same item appears on multiple lines
      const currentQtyMap = new Map<string, number>();
      for (const item of itemRows) {
        currentQtyMap.set(item.id, item.quantity ?? 0);
      }

      const preparedLines = resolvedLines.map((line) => {
        const item = itemMap.get(line.itemId)!;

        let selectedUnit: ItemUnit | undefined;
        if (line.itemUnitId) {
          selectedUnit = unitById.get(line.itemUnitId);
          if (!selectedUnit || selectedUnit.itemId !== item.id) {
            throw new BadRequestError(
              `Invalid packaging unit (${line.itemUnitId}) for item "${item.name}"`,
            );
          }
        } else {
          selectedUnit = baseUnitByItemId.get(item.id);
        }

        const unitName = selectedUnit?.unitName ?? item.baseUnit;
        const conversionFactor = selectedUnit?.conversionFactor ?? 1;
        const baseQuantity = line.quantity * conversionFactor;
        const unitCost = round2(line.unitCost);
        const lineTotal = round2(unitCost * line.quantity);
        totalUnits += baseQuantity;
        totalCost = round2(totalCost + lineTotal);

        const prevQty = currentQtyMap.get(item.id) ?? 0;
        const nextQty =
          input.mode === 'receive'
            ? prevQty + baseQuantity
            : Math.max(0, prevQty - baseQuantity);
        currentQtyMap.set(item.id, nextQty);

        return {
          itemId: item.id,
          itemUnitId: selectedUnit?.id ?? null,
          itemName: item.name,
          unitName,
          sourceLineNo: line.sourceLineNo?.trim() || null,
          conversionFactor,
          upc: selectedUnit?.barcode ?? item.upc,
          unitCost,
          baseUnitCost: round2(unitCost / conversionFactor),
          quantity: line.quantity,
          baseQuantity,
          lineTotal,
        };
      });

      // Apply item stock & cost updates (base unit cost on items + unit cost on item_units)
      const latestBaseCostByItem = new Map<string, number>();
      const latestCostByUnit = new Map<string, number>();
      for (const line of preparedLines) {
        latestBaseCostByItem.set(line.itemId, line.baseUnitCost);
        if (line.itemUnitId) {
          latestCostByUnit.set(line.itemUnitId, line.unitCost);
        }
      }

      for (const itemId of uniqueItemIds) {
        const nextQty = currentQtyMap.get(itemId) ?? 0;
        const updates: Partial<typeof items.$inferInsert> = {
          quantity: nextQty,
          updatedAt: new Date(),
        };
        if (input.mode === 'receive') {
          const newBaseCost = latestBaseCostByItem.get(itemId);
          if (newBaseCost !== undefined) {
            updates.costPrice = newBaseCost.toFixed(2);
          }
        }
        await tx.update(items).set(updates).where(eq(items.id, itemId));

        if (input.mode === 'receive') {
          const baseUnit = baseUnitByItemId.get(itemId);
          const newBaseCost = latestBaseCostByItem.get(itemId);
          if (baseUnit && newBaseCost !== undefined && !latestCostByUnit.has(baseUnit.id)) {
            await tx
              .update(itemUnits)
              .set({ costPrice: newBaseCost.toFixed(2), updatedAt: new Date() })
              .where(eq(itemUnits.id, baseUnit.id));
          }
        }
      }

      if (input.mode === 'receive') {
        for (const [unitId, unitCost] of latestCostByUnit.entries()) {
          await tx
            .update(itemUnits)
            .set({ costPrice: unitCost.toFixed(2), updatedAt: new Date() })
            .where(eq(itemUnits.id, unitId));
        }
      }

      // Apply supplier balance update when paymentType === 'credit'
      if (input.paymentType === 'credit') {
        const currentBalance = Number(supplier.balance);
        const nextBalance =
          input.mode === 'receive'
            ? round2(currentBalance + totalCost)
            : round2(currentBalance - totalCost);

        await tx
          .update(suppliers)
          .set({
            balance: nextBalance.toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(suppliers.id, supplier.id));
      }

      const poNumber = input.poNumber?.trim() || (await generatePoNumber(tx, input.mode));

      const [created] = await tx
        .insert(receivings)
        .values({
          poNumber,
          mode: input.mode,
          supplierId: supplier.id,
          employeeId: input.employeeId,
          location: input.location?.trim() || supplier.location || 'Phnom Penh',
          paymentType: input.paymentType,
          notes: input.notes?.trim() || null,
          totalUnits,
          totalCost: totalCost.toFixed(2),
        })
        .returning();

      const insertedLines = await tx
        .insert(receivingLines)
        .values(
          preparedLines.map((l) => ({
            receivingId: created.id,
            itemId: l.itemId,
            itemUnitId: l.itemUnitId,
            itemName: l.itemName,
            unitName: l.unitName,
            sourceLineNo: l.sourceLineNo,
            conversionFactor: l.conversionFactor,
            upc: l.upc,
            unitCost: l.unitCost.toFixed(2),
            quantity: l.quantity,
            baseQuantity: l.baseQuantity,
            lineTotal: l.lineTotal.toFixed(2),
          })),
        )
        .returning();

      // Learn supplier-to-item aliases in receive mode so future imports auto-match
      if (input.mode === 'receive') {
        for (const line of resolvedLines) {
          if (line.supplierSku || line.supplierItemName) {
            await upsertSupplierItemAlias(tx, {
              supplierId: supplier.id,
              itemId: line.itemId,
              supplierSku: line.supplierSku,
              supplierItemName: line.supplierItemName,
              lastCostPrice: line.unitCost,
            });
          }
        }
      }

      return formatReceiving(created, {
        supplierName: supplier.companyName,
        employeeName: employee?.name ?? null,
        lines: insertedLines,
      });
    });
  },

  async list(filters: {
    page?: number;
    limit?: number;
    mode?: ReceivingMode;
    supplierId?: string;
  }) {
    const { page, limit, offset } = parsePagination(filters.page ?? 1, filters.limit ?? 20);

    const conditions = [];
    if (filters.mode) conditions.push(eq(receivings.mode, filters.mode));
    if (filters.supplierId) conditions.push(eq(receivings.supplierId, filters.supplierId));

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, [{ total }]] = await Promise.all([
      db
        .select({
          receiving: receivings,
          supplierName: suppliers.companyName,
          employeeName: employees.name,
        })
        .from(receivings)
        .leftJoin(suppliers, eq(receivings.supplierId, suppliers.id))
        .leftJoin(employees, eq(receivings.employeeId, employees.id))
        .where(where)
        .orderBy(desc(receivings.createdAt))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() }).from(receivings).where(where),
    ]);

    const recIds = rows.map((r) => r.receiving.id);
    const allLines =
      recIds.length > 0
        ? await db
            .select()
            .from(receivingLines)
            .where(inArray(receivingLines.receivingId, recIds))
        : [];
    const linesByRecId = new Map<string, ReceivingLine[]>();
    for (const line of allLines) {
      const list = linesByRecId.get(line.receivingId) ?? [];
      list.push(line);
      linesByRecId.set(line.receivingId, list);
    }

    return {
      items: rows.map((r) =>
        formatReceiving(r.receiving, {
          supplierName: r.supplierName,
          employeeName: r.employeeName,
          lines: linesByRecId.get(r.receiving.id) ?? [],
        }),
      ),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async getById(id: string) {
    const [row] = await db
      .select({
        receiving: receivings,
        supplierName: suppliers.companyName,
        employeeName: employees.name,
      })
      .from(receivings)
      .leftJoin(suppliers, eq(receivings.supplierId, suppliers.id))
      .leftJoin(employees, eq(receivings.employeeId, employees.id))
      .where(eq(receivings.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundError('Receiving record not found');
    }

    const lines = await db
      .select()
      .from(receivingLines)
      .where(eq(receivingLines.receivingId, id));

    return formatReceiving(row.receiving, {
      supplierName: row.supplierName,
      employeeName: row.employeeName,
      lines,
    });
  },
};
