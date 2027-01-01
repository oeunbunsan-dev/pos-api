import { and, count, desc, eq, gt, gte, ilike, inArray, lte, or } from 'drizzle-orm';
import { BadRequestError, NotFoundError, UnauthorizedError } from '@/common/errors/app-error';
import {
  getStockAlertTransition,
  type StockTransitionAlert,
  telegramService,
} from '@/common/services/telegram.service';
import { parsePagination } from '@/common/utils/response';
import { db } from '@/db';
import {
  customerDebtLedger,
  customers,
  employees,
  type HeldSale,
  type HeldSaleLineSnapshot,
  heldSales,
  type ItemUnit,
  items,
  itemUnits,
  type Sale,
  type SaleLine,
  type SalePaymentMethod,
  type SaleStatus,
  saleLines,
  sales,
  storeSettings,
} from '@/db/schema';

// Temporarily deactivate stock checks/deductions on sales; set to true to re-enable
const SALES_STOCK_ENABLED = false;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function toKhr100(usdAmount: number, khrRate: number): number {
  return Math.round((usdAmount * khrRate) / 100) * 100;
}

function formatSaleLine(line: SaleLine) {
  return {
    id: line.id,
    saleId: line.saleId,
    itemId: line.itemId,
    itemUnitId: line.itemUnitId ?? null,
    itemName: line.itemName,
    unitName: line.unitName,
    conversionFactor: line.conversionFactor,
    unitPrice: Number(line.unitPrice),
    unitCost: Number(line.unitCost),
    quantity: line.quantity,
    baseQuantity: line.baseQuantity,
    discountType: (line.discountType === 'amount' ? 'amount' : 'percent') as 'percent' | 'amount',
    discountValue: Number(line.discountValue ?? 0),
    discountAmount: Number(line.discountAmount ?? 0),
    lineTotal: Number(line.lineTotal),
    lineProfit: Number(line.lineProfit),
  };
}

function formatSale(
  sale: Sale,
  opts: {
    customerName?: string | null;
    employeeName?: string | null;
    lines?: SaleLine[];
  } = {},
) {
  return {
    id: sale.id,
    invoiceNo: sale.invoiceNo,
    customerId: sale.customerId,
    customerName: opts.customerName ?? 'Walk-in Customer',
    employeeId: sale.employeeId,
    employeeName: opts.employeeName ?? null,
    paymentMethod: sale.paymentMethod,
    subtotal: Number(sale.subtotal),
    discountPercent: Number(sale.discountPercent),
    discountAmount: Number(sale.discountAmount),
    total: Number(sale.total),
    previousDebt: Number(sale.previousDebt ?? 0),
    totalDebt: Number(sale.totalDebt ?? sale.total),
    khrRate: sale.khrRate,
    totalKhr: sale.totalKhr,
    paid: Number(sale.paid),
    remainingDebt: Number(sale.remainingDebt ?? 0),
    change: Number(sale.change),
    status: sale.status,
    createdAt: sale.createdAt,
    ...(opts.lines !== undefined ? { lines: opts.lines.map(formatSaleLine) } : {}),
  };
}

async function generateNextInvoiceNo(tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) {
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;
  const [latest] = await tx
    .select({ invoiceNo: sales.invoiceNo })
    .from(sales)
    .where(ilike(sales.invoiceNo, `${prefix}%`))
    .orderBy(desc(sales.invoiceNo))
    .limit(1);

  let nextSeq = 1;
  if (latest?.invoiceNo) {
    const parts = latest.invoiceNo.split('-');
    const lastNum = Number.parseInt(parts[parts.length - 1] ?? '0', 10);
    if (!Number.isNaN(lastNum)) {
      nextSeq = lastNum + 1;
    }
  }

  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

async function generateNextHoldCode(tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) {
  const prefix = 'HOLD-';
  const [latest] = await tx
    .select({ holdCode: heldSales.holdCode })
    .from(heldSales)
    .where(ilike(heldSales.holdCode, `${prefix}%`))
    .orderBy(desc(heldSales.holdCode))
    .limit(1);

  let nextSeq = 1;
  if (latest?.holdCode) {
    const parts = latest.holdCode.split('-');
    const lastNum = Number.parseInt(parts[parts.length - 1] ?? '0', 10);
    if (!Number.isNaN(lastNum)) {
      nextSeq = lastNum + 1;
    }
  }

  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

function formatHeldSale(
  held: HeldSale,
  opts: {
    customerName?: string | null;
    customerPhone?: string | null;
    customerDebtBalance?: number;
    employeeName?: string | null;
  } = {},
) {
  return {
    id: held.id,
    holdCode: held.holdCode,
    note: held.note ?? null,
    customerId: held.customerId,
    customerName: opts.customerName ?? 'Walk-in Customer',
    customerPhone: opts.customerPhone ?? null,
    customerDebtBalance: opts.customerDebtBalance ?? 0,
    employeeId: held.employeeId,
    employeeName: opts.employeeName ?? null,
    discountPercent: Number(held.discountPercent ?? 0),
    estimatedTotal: Number(held.estimatedTotal ?? 0),
    itemCount: held.itemCount,
    lines: held.lines ?? [],
    createdAt: held.createdAt,
    updatedAt: held.updatedAt,
  };
}

export const salesService = {
  async create(input: {
    customerId?: string | null;
    heldSaleId?: string | null;
    employeeId: string;
    paymentMethod: SalePaymentMethod;
    discountPercent?: number;
    paid: number;
    lines: Array<{
      itemId: string;
      itemUnitId?: string | null;
      quantity: number;
      discountType?: 'percent' | 'amount';
      discountValue?: number;
    }>;
  }) {
    const stockAlerts: StockTransitionAlert[] = [];

    const saleResult = await db.transaction(async (tx) => {
      const [settings] = await tx
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.id, 'default'))
        .limit(1);
      const khrRate = settings?.khrRate ?? 4100;

      let customerName = 'Walk-in Customer';
      let previousDebt = 0;
      if (input.customerId) {
        const [customer] = await tx
          .select()
          .from(customers)
          .where(eq(customers.id, input.customerId))
          .limit(1);
        if (!customer) {
          throw new NotFoundError('Customer not found');
        }
        customerName = customer.name;
        previousDebt = round2(Number(customer.debtBalance ?? 0));
      }

      const [employee] = await tx
        .select({ name: employees.name })
        .from(employees)
        .where(eq(employees.id, input.employeeId))
        .limit(1);
      if (!employee) {
        throw new UnauthorizedError('Employee session is no longer valid. Please log in again.');
      }

      const uniqueItemIds = Array.from(new Set(input.lines.map((l) => l.itemId)));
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

      // Resolve unit & conversion for each line, and aggregate base quantities per itemId
      const baseQtyByItemId = new Map<string, number>();
      let subtotal = 0;
      let subtotalKhr = 0;

      const computedLines = input.lines.map((line) => {
        const item = itemMap.get(line.itemId);
        if (!item) {
          throw new NotFoundError(`Item not found: ${line.itemId}`);
        }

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
        const unitPrice = selectedUnit ? Number(selectedUnit.sellingPrice) : Number(item.sellingPrice);
        const unitCost = selectedUnit ? Number(selectedUnit.costPrice) : Number(item.costPrice);
        const grossLineTotal = round2(unitPrice * line.quantity);
        const lineDiscountType: 'percent' | 'amount' =
          line.discountType === 'amount' ? 'amount' : 'percent';
        const rawDiscountValue = Number.isFinite(line.discountValue)
          ? Math.max(0, line.discountValue ?? 0)
          : 0;
        const lineDiscountValue =
          lineDiscountType === 'percent'
            ? round2(Math.min(100, rawDiscountValue))
            : round2(Math.min(grossLineTotal, rawDiscountValue));
        const lineDiscountAmount =
          lineDiscountType === 'percent'
            ? round2(grossLineTotal * (lineDiscountValue / 100))
            : lineDiscountValue;
        const lineTotal = round2(Math.max(0, grossLineTotal - lineDiscountAmount));
        const lineProfit = round2(lineTotal - unitCost * line.quantity);
        subtotal = round2(subtotal + lineTotal);

        const unitPriceKhr = toKhr100(unitPrice, khrRate);
        const grossLineKhr = Math.max(0, unitPriceKhr * line.quantity);
        const lineDiscountKhr =
          lineDiscountType === 'percent'
            ? Math.min(
                grossLineKhr,
                Math.round((grossLineKhr * (lineDiscountValue / 100)) / 100) * 100,
              )
            : Math.min(grossLineKhr, toKhr100(lineDiscountValue, khrRate));
        const lineTotalKhr = Math.max(0, grossLineKhr - lineDiscountKhr);
        subtotalKhr += lineTotalKhr;

        baseQtyByItemId.set(item.id, (baseQtyByItemId.get(item.id) ?? 0) + baseQuantity);

        return {
          itemId: item.id,
          itemUnitId: selectedUnit?.id ?? null,
          itemName: item.name,
          unitName,
          conversionFactor,
          unitPrice,
          unitCost,
          quantity: line.quantity,
          baseQuantity,
          discountType: lineDiscountType,
          discountValue: lineDiscountValue,
          discountAmount: lineDiscountAmount,
          lineTotal,
          lineProfit,
        };
      });

      if (SALES_STOCK_ENABLED) {
        for (const [itemId, totalBaseQty] of baseQtyByItemId.entries()) {
          const item = itemMap.get(itemId)!;
          if (item.quantity !== null && item.quantity < totalBaseQty) {
            throw new BadRequestError(
              `Insufficient stock for "${item.name}". Available: ${item.quantity} ${item.baseUnit}, requested: ${totalBaseQty} ${item.baseUnit}`,
            );
          }
        }
      }

      const discountPercent = round2(Math.min(100, Math.max(0, input.discountPercent ?? 0)));
      const discountAmount = round2(subtotal * (discountPercent / 100));
      const total = round2(Math.max(0, subtotal - discountAmount));
      const discountAmountKhr =
        discountPercent > 0
          ? Math.round((subtotalKhr * (discountPercent / 100)) / 100) * 100
          : 0;
      const totalKhr = Math.max(0, subtotalKhr - discountAmountKhr);
      const paid = round2(Math.max(0, input.paid));

      // Walk-in customers must pay in full; registered customers may buy on credit or pay down old debt
      if (!input.customerId && paid < total) {
        throw new BadRequestError(
          `Paid amount ($${paid.toFixed(2)}) is less than sale total ($${total.toFixed(2)}). Select a customer to allow credit sales.`,
        );
      }

      const totalDebt = round2(previousDebt + total);
      const remainingDebt = input.customerId ? round2(Math.max(0, totalDebt - paid)) : 0;
      const change = round2(Math.max(0, paid - totalDebt));
      const invoiceNo = await generateNextInvoiceNo(tx);

      // Decrement stock in base units for tracked items (where quantity !== null)
      if (SALES_STOCK_ENABLED) {
        for (const [itemId, totalBaseQty] of baseQtyByItemId.entries()) {
          const item = itemMap.get(itemId)!;
          if (item.quantity !== null) {
            const nextQuantity = item.quantity - totalBaseQty;
            await tx
              .update(items)
              .set({
                quantity: nextQuantity,
                updatedAt: new Date(),
              })
              .where(eq(items.id, itemId));

            const transition = getStockAlertTransition({
              previousQuantity: item.quantity,
              newQuantity: nextQuantity,
              lowStockThreshold: item.lowStockThreshold,
            });
            if (transition) {
              stockAlerts.push({
                name: item.name,
                upc: item.upc ?? null,
                categoryFullPath: item.categoryFullPath,
                previousQuantity: item.quantity,
                newQuantity: nextQuantity,
                lowStockThreshold: item.lowStockThreshold,
                baseUnit: item.baseUnit,
                status: transition,
              });
            }
          }
        }
      }

      const [createdSale] = await tx
        .insert(sales)
        .values({
          invoiceNo,
          customerId: input.customerId ?? null,
          employeeId: input.employeeId,
          paymentMethod: input.paymentMethod,
          subtotal: subtotal.toFixed(2),
          discountPercent: discountPercent.toFixed(2),
          discountAmount: discountAmount.toFixed(2),
          total: total.toFixed(2),
          previousDebt: previousDebt.toFixed(2),
          totalDebt: totalDebt.toFixed(2),
          khrRate,
          totalKhr,
          paid: paid.toFixed(2),
          remainingDebt: remainingDebt.toFixed(2),
          change: change.toFixed(2),
          status: 'completed',
        })
        .returning();

      if (input.customerId && remainingDebt !== previousDebt) {
        await tx
          .update(customers)
          .set({
            debtBalance: remainingDebt.toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(customers.id, input.customerId));

        const debtDelta = round2(Math.abs(remainingDebt - previousDebt));
        const ledgerType = remainingDebt > previousDebt ? 'sale_credit' : 'repayment';
        await tx.insert(customerDebtLedger).values({
          customerId: input.customerId,
          saleId: createdSale.id,
          employeeId: input.employeeId,
          type: ledgerType,
          amount: debtDelta.toFixed(2),
          balanceBefore: previousDebt.toFixed(2),
          balanceAfter: remainingDebt.toFixed(2),
          paymentMethod: input.paymentMethod,
          note:
            ledgerType === 'sale_credit'
              ? `Invoice ${invoiceNo} (unpaid balance)`
              : `Invoice ${invoiceNo} (paid down previous debt)`,
        });
      }

      const insertedLines = await tx
        .insert(saleLines)
        .values(
          computedLines.map((l) => ({
            saleId: createdSale.id,
            itemId: l.itemId,
            itemUnitId: l.itemUnitId,
            itemName: l.itemName,
            unitName: l.unitName,
            conversionFactor: l.conversionFactor,
            unitPrice: l.unitPrice.toFixed(4),
            unitCost: l.unitCost.toFixed(4),
            quantity: l.quantity,
            baseQuantity: l.baseQuantity,
            discountType: l.discountType,
            discountValue: l.discountValue.toFixed(2),
            discountAmount: l.discountAmount.toFixed(2),
            lineTotal: l.lineTotal.toFixed(2),
            lineProfit: l.lineProfit.toFixed(2),
          })),
        )
        .returning();

      if (input.heldSaleId) {
        await tx.delete(heldSales).where(eq(heldSales.id, input.heldSaleId));
      }

      return formatSale(createdSale, {
        customerName,
        employeeName: employee?.name ?? null,
        lines: insertedLines,
      });
    });

    if (stockAlerts.length > 0) {
      void telegramService.notifyStockTransitions(stockAlerts, {
        invoiceNo: saleResult.invoiceNo,
        source: 'sale',
      });
    }

    return saleResult;
  },

  async list(filters: {
    page?: number;
    limit?: number;
    search?: string;
    status?: SaleStatus;
    debtStatus?: 'in_debt' | 'paid';
    paymentMethod?: SalePaymentMethod;
    from?: string;
    to?: string;
  }) {
    const { page, limit, offset } = parsePagination(filters.page ?? 1, filters.limit ?? 20);

    const conditions = [];
    if (filters.status) {
      conditions.push(eq(sales.status, filters.status));
    }
    if (filters.debtStatus === 'in_debt') {
      conditions.push(gt(sales.remainingDebt, '0'));
    } else if (filters.debtStatus === 'paid') {
      conditions.push(lte(sales.remainingDebt, '0'));
    }
    if (filters.paymentMethod) {
      conditions.push(eq(sales.paymentMethod, filters.paymentMethod));
    }
    if (filters.from) {
      const fromDate = new Date(filters.from);
      if (!Number.isNaN(fromDate.getTime())) {
        conditions.push(gte(sales.createdAt, fromDate));
      }
    }
    if (filters.to) {
      const toDate = new Date(filters.to);
      if (!Number.isNaN(toDate.getTime())) {
        conditions.push(lte(sales.createdAt, toDate));
      }
    }

    const term = filters.search?.trim();
    if (term) {
      const matchingCustomers = await db
        .select({ id: customers.id })
        .from(customers)
        .where(ilike(customers.name, `%${term}%`));
      const matchingCustomerIds = matchingCustomers.map((c) => c.id);

      if (matchingCustomerIds.length > 0) {
        conditions.push(
          or(
            ilike(sales.invoiceNo, `%${term}%`),
            inArray(sales.customerId, matchingCustomerIds),
          ),
        );
      } else {
        conditions.push(ilike(sales.invoiceNo, `%${term}%`));
      }
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, [{ total }]] = await Promise.all([
      db
        .select({
          sale: sales,
          customerName: customers.name,
          employeeName: employees.name,
        })
        .from(sales)
        .leftJoin(customers, eq(sales.customerId, customers.id))
        .leftJoin(employees, eq(sales.employeeId, employees.id))
        .where(where)
        .orderBy(desc(sales.createdAt))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() }).from(sales).where(where),
    ]);

    const saleIds = rows.map((r) => r.sale.id);
    const allLines =
      saleIds.length > 0
        ? await db.select().from(saleLines).where(inArray(saleLines.saleId, saleIds))
        : [];
    const linesBySaleId = new Map<string, SaleLine[]>();
    for (const line of allLines) {
      const list = linesBySaleId.get(line.saleId) ?? [];
      list.push(line);
      linesBySaleId.set(line.saleId, list);
    }

    return {
      items: rows.map((r) =>
        formatSale(r.sale, {
          customerName: r.customerName,
          employeeName: r.employeeName,
          lines: linesBySaleId.get(r.sale.id) ?? [],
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
        sale: sales,
        customerName: customers.name,
        employeeName: employees.name,
      })
      .from(sales)
      .leftJoin(customers, eq(sales.customerId, customers.id))
      .leftJoin(employees, eq(sales.employeeId, employees.id))
      .where(eq(sales.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundError('Sale not found');
    }

    const lines = await db.select().from(saleLines).where(eq(saleLines.saleId, id));

    return formatSale(row.sale, {
      customerName: row.customerName,
      employeeName: row.employeeName,
      lines,
    });
  },

  async refund(id: string) {
    return db.transaction(async (tx) => {
      const [existing] = await tx.select().from(sales).where(eq(sales.id, id)).limit(1);
      if (!existing) {
        throw new NotFoundError('Sale not found');
      }
      if (existing.status === 'refunded') {
        throw new BadRequestError('Sale has already been refunded');
      }

      const lines = await tx.select().from(saleLines).where(eq(saleLines.saleId, id));

      // Restore stock for each tracked item
      if (SALES_STOCK_ENABLED) {
        for (const line of lines) {
          if (!line.itemId) continue;
          const [item] = await tx
            .select()
            .from(items)
            .where(eq(items.id, line.itemId))
            .limit(1);
          if (item && item.quantity !== null) {
            await tx
              .update(items)
              .set({
                quantity: item.quantity + line.baseQuantity,
                updatedAt: new Date(),
              })
              .where(eq(items.id, item.id));
          }
        }
      }

      const [updated] = await tx
        .update(sales)
        .set({ status: 'refunded' })
        .where(eq(sales.id, id))
        .returning();

      let customerName: string | null = null;
      if (updated.customerId) {
        const [c] = await tx
          .select({ name: customers.name, debtBalance: customers.debtBalance })
          .from(customers)
          .where(eq(customers.id, updated.customerId))
          .limit(1);
        customerName = c?.name ?? null;

        // Reverse any debt change that this sale introduced
        if (c) {
          const saleDebtDelta = round2(
            Number(existing.remainingDebt ?? 0) - Number(existing.previousDebt ?? 0),
          );
          if (saleDebtDelta !== 0) {
            const currentDebt = round2(Number(c.debtBalance ?? 0));
            const nextDebt = round2(Math.max(0, currentDebt - saleDebtDelta));
            await tx
              .update(customers)
              .set({
                debtBalance: nextDebt.toFixed(2),
                updatedAt: new Date(),
              })
              .where(eq(customers.id, updated.customerId));

            await tx.insert(customerDebtLedger).values({
              customerId: updated.customerId,
              saleId: updated.id,
              employeeId: updated.employeeId,
              type: 'refund',
              amount: round2(Math.abs(nextDebt - currentDebt)).toFixed(2),
              balanceBefore: currentDebt.toFixed(2),
              balanceAfter: nextDebt.toFixed(2),
              paymentMethod: updated.paymentMethod,
              note: `Refund of invoice ${updated.invoiceNo}`,
            });
          }
        }
      }

      const [emp] = await tx
        .select({ name: employees.name })
        .from(employees)
        .where(eq(employees.id, updated.employeeId))
        .limit(1);

      return formatSale(updated, {
        customerName,
        employeeName: emp?.name ?? null,
        lines,
      });
    });
  },

  async holdSale(input: {
    customerId?: string | null;
    employeeId: string;
    note?: string | null;
    discountPercent?: number;
    lines: Array<{
      itemId: string;
      itemUnitId?: string | null;
      quantity: number;
      discountType?: 'percent' | 'amount';
      discountValue?: number;
    }>;
  }) {
    return db.transaction(async (tx) => {
      let customerName = 'Walk-in Customer';
      let customerPhone: string | null = null;
      let customerDebtBalance = 0;

      if (input.customerId) {
        const [customer] = await tx
          .select()
          .from(customers)
          .where(eq(customers.id, input.customerId))
          .limit(1);
        if (!customer) {
          throw new NotFoundError('Customer not found');
        }
        customerName = customer.name;
        customerPhone = customer.phoneNumber ?? null;
        customerDebtBalance = round2(Number(customer.debtBalance ?? 0));
      }

      const [employee] = await tx
        .select({ name: employees.name })
        .from(employees)
        .where(eq(employees.id, input.employeeId))
        .limit(1);
      if (!employee) {
        throw new UnauthorizedError('Employee session is no longer valid. Please log in again.');
      }

      const uniqueItemIds = Array.from(new Set(input.lines.map((l) => l.itemId)));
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

      let subtotal = 0;
      let itemCount = 0;
      const snapshots: HeldSaleLineSnapshot[] = input.lines.map((line) => {
        const item = itemMap.get(line.itemId);
        if (!item) {
          throw new NotFoundError(`Item not found: ${line.itemId}`);
        }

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
        const unitPrice = selectedUnit ? Number(selectedUnit.sellingPrice) : Number(item.sellingPrice);
        const grossLineTotal = round2(unitPrice * line.quantity);
        const lineDiscountType: 'percent' | 'amount' =
          line.discountType === 'amount' ? 'amount' : 'percent';
        const rawDiscountValue = Number.isFinite(line.discountValue)
          ? Math.max(0, line.discountValue ?? 0)
          : 0;
        const lineDiscountValue =
          lineDiscountType === 'percent'
            ? round2(Math.min(100, rawDiscountValue))
            : round2(Math.min(grossLineTotal, rawDiscountValue));
        const lineDiscountAmount =
          lineDiscountType === 'percent'
            ? round2(grossLineTotal * (lineDiscountValue / 100))
            : lineDiscountValue;
        const lineTotal = round2(Math.max(0, grossLineTotal - lineDiscountAmount));

        subtotal = round2(subtotal + lineTotal);
        itemCount += line.quantity;

        return {
          itemId: item.id,
          itemUnitId: selectedUnit?.id ?? null,
          itemName: item.name,
          unitName,
          conversionFactor,
          unitPrice,
          quantity: line.quantity,
          discountType: lineDiscountType,
          discountValue: lineDiscountValue,
        };
      });

      const discountPercent = round2(Math.min(100, Math.max(0, input.discountPercent ?? 0)));
      const discountAmount = round2(subtotal * (discountPercent / 100));
      const estimatedTotal = round2(Math.max(0, subtotal - discountAmount));
      const holdCode = await generateNextHoldCode(tx);

      const [created] = await tx
        .insert(heldSales)
        .values({
          holdCode,
          note: input.note?.trim() || null,
          customerId: input.customerId ?? null,
          employeeId: input.employeeId,
          discountPercent: discountPercent.toFixed(2),
          estimatedTotal: estimatedTotal.toFixed(2),
          itemCount,
          lines: snapshots,
        })
        .returning();

      return formatHeldSale(created, {
        customerName,
        customerPhone,
        customerDebtBalance,
        employeeName: employee.name,
      });
    });
  },

  async listHeldSales() {
    const rows = await db
      .select({
        held: heldSales,
        customerName: customers.name,
        customerPhone: customers.phoneNumber,
        customerDebtBalance: customers.debtBalance,
        employeeName: employees.name,
      })
      .from(heldSales)
      .leftJoin(customers, eq(heldSales.customerId, customers.id))
      .leftJoin(employees, eq(heldSales.employeeId, employees.id))
      .orderBy(desc(heldSales.createdAt));

    return rows.map((r) =>
      formatHeldSale(r.held, {
        customerName: r.customerName,
        customerPhone: r.customerPhone,
        customerDebtBalance: r.customerDebtBalance ? Number(r.customerDebtBalance) : 0,
        employeeName: r.employeeName,
      }),
    );
  },

  async getHeldSaleById(id: string) {
    const [row] = await db
      .select({
        held: heldSales,
        customerName: customers.name,
        customerPhone: customers.phoneNumber,
        customerDebtBalance: customers.debtBalance,
        employeeName: employees.name,
      })
      .from(heldSales)
      .leftJoin(customers, eq(heldSales.customerId, customers.id))
      .leftJoin(employees, eq(heldSales.employeeId, employees.id))
      .where(eq(heldSales.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundError('Paused sale not found');
    }

    const snapshots = row.held.lines ?? [];
    const uniqueItemIds = Array.from(new Set(snapshots.map((l) => l.itemId)));
    const [itemRows, unitRows] =
      uniqueItemIds.length > 0
        ? await Promise.all([
            db.select().from(items).where(inArray(items.id, uniqueItemIds)),
            db.select().from(itemUnits).where(inArray(itemUnits.itemId, uniqueItemIds)),
          ])
        : [[], []];

    const itemMap = new Map(itemRows.map((i) => [i.id, i]));
    const unitsByItemId = new Map<string, ItemUnit[]>();
    const unitById = new Map<string, ItemUnit>();
    for (const unit of unitRows) {
      unitById.set(unit.id, unit);
      const list = unitsByItemId.get(unit.itemId) ?? [];
      list.push(unit);
      unitsByItemId.set(unit.itemId, list);
    }

    const warnings: string[] = [];
    const hydratedLines = snapshots
      .map((snap) => {
        const liveItem = itemMap.get(snap.itemId);
        if (!liveItem) {
          warnings.push(`"${snap.itemName}" is no longer in the catalog and was skipped.`);
          return null;
        }

        const liveUnits = unitsByItemId.get(liveItem.id) ?? [];
        let liveUnit: ItemUnit | undefined;
        if (snap.itemUnitId) {
          liveUnit = unitById.get(snap.itemUnitId);
          if (!liveUnit || liveUnit.itemId !== liveItem.id) {
            liveUnit = liveUnits.find((u) => u.isDefaultSale) ?? liveUnits.find((u) => u.isBaseUnit);
            warnings.push(
              `Packaging unit "${snap.unitName}" for "${liveItem.name}" changed; defaulted to "${liveUnit?.unitName ?? liveItem.baseUnit}".`,
            );
          }
        } else {
          liveUnit = liveUnits.find((u) => u.isBaseUnit) ?? liveUnits[0];
        }

        const livePrice = liveUnit ? Number(liveUnit.sellingPrice) : Number(liveItem.sellingPrice);
        if (Math.abs(livePrice - snap.unitPrice) >= 0.01) {
          warnings.push(
            `Price updated for "${liveItem.name}" ($${snap.unitPrice.toFixed(2)} → $${livePrice.toFixed(2)}).`,
          );
        }

        return {
          ...snap,
          itemUnitId: liveUnit?.id ?? null,
          itemName: liveItem.name,
          unitName: liveUnit?.unitName ?? liveItem.baseUnit,
          conversionFactor: liveUnit?.conversionFactor ?? 1,
          unitPrice: livePrice,
          item: {
            id: liveItem.id,
            name: liveItem.name,
            upc: liveItem.upc ?? '',
            categoryFullPath: liveItem.categoryFullPath,
            baseUnit: liveItem.baseUnit,
            sellingPrice: Number(liveItem.sellingPrice),
            quantity: liveItem.quantity,
            lowStockThreshold: liveItem.lowStockThreshold,
            imageUrl: liveItem.imageUrl ?? null,
            units: liveUnits.map((u) => ({
              id: u.id,
              unitName: u.unitName,
              conversionFactor: u.conversionFactor,
              barcode: u.barcode ?? null,
              costPrice: Number(u.costPrice),
              sellingPrice: Number(u.sellingPrice),
              isBaseUnit: u.isBaseUnit,
              isDefaultSale: u.isDefaultSale,
              isDefaultReceive: u.isDefaultReceive,
            })),
          },
        };
      })
      .filter((line): line is NonNullable<typeof line> => line !== null);

    return {
      ...formatHeldSale(row.held, {
        customerName: row.customerName,
        customerPhone: row.customerPhone,
        customerDebtBalance: row.customerDebtBalance ? Number(row.customerDebtBalance) : 0,
        employeeName: row.employeeName,
      }),
      lines: hydratedLines,
      warnings,
    };
  },

  async deleteHeldSale(id: string) {
    const [deleted] = await db.delete(heldSales).where(eq(heldSales.id, id)).returning();
    if (!deleted) {
      throw new NotFoundError('Paused sale not found');
    }
    return formatHeldSale(deleted);
  },

  async repay(
    id: string,
    input: {
      amount: number;
      employeeId: string;
      paymentMethod?: SalePaymentMethod;
      note?: string | null;
    },
  ) {
    return db.transaction(async (tx) => {
      const [existing] = await tx.select().from(sales).where(eq(sales.id, id)).limit(1);
      if (!existing) {
        throw new NotFoundError('Sale not found');
      }
      if (existing.status === 'refunded') {
        throw new BadRequestError('Cannot repay a refunded invoice');
      }

      const currentRemaining = round2(Number(existing.remainingDebt ?? 0));
      if (currentRemaining <= 0) {
        throw new BadRequestError('This invoice has no outstanding debt');
      }

      const repayAmount = round2(input.amount);
      if (!Number.isFinite(repayAmount) || repayAmount <= 0) {
        throw new BadRequestError('Repayment amount must be greater than 0');
      }
      if (repayAmount > round2(currentRemaining + 0.01)) {
        throw new BadRequestError(
          `Repayment amount ($${repayAmount.toFixed(2)}) exceeds remaining debt ($${currentRemaining.toFixed(2)})`,
        );
      }

      const appliedAmount = Math.min(repayAmount, currentRemaining);
      const nextPaid = round2(Number(existing.paid ?? 0) + appliedAmount);
      const nextRemaining = round2(Math.max(0, currentRemaining - appliedAmount));
      const method: SalePaymentMethod = input.paymentMethod ?? existing.paymentMethod;

      const [updated] = await tx
        .update(sales)
        .set({
          paid: nextPaid.toFixed(2),
          remainingDebt: nextRemaining.toFixed(2),
        })
        .where(eq(sales.id, id))
        .returning();

      let customerName: string | null = null;
      if (updated.customerId) {
        const [customer] = await tx
          .select({ name: customers.name, debtBalance: customers.debtBalance })
          .from(customers)
          .where(eq(customers.id, updated.customerId))
          .limit(1);

        if (customer) {
          customerName = customer.name;
          const balanceBefore = round2(Number(customer.debtBalance ?? 0));
          const balanceAfter = round2(Math.max(0, balanceBefore - appliedAmount));

          await tx
            .update(customers)
            .set({
              debtBalance: balanceAfter.toFixed(2),
              updatedAt: new Date(),
            })
            .where(eq(customers.id, updated.customerId));

          await tx.insert(customerDebtLedger).values({
            customerId: updated.customerId,
            saleId: updated.id,
            employeeId: input.employeeId,
            type: 'repayment',
            amount: appliedAmount.toFixed(2),
            balanceBefore: balanceBefore.toFixed(2),
            balanceAfter: balanceAfter.toFixed(2),
            paymentMethod: method,
            note: input.note?.trim() || `Repayment for invoice ${updated.invoiceNo}`,
          });
        }
      }

      const [lines, [emp]] = await Promise.all([
        tx.select().from(saleLines).where(eq(saleLines.saleId, id)),
        tx
          .select({ name: employees.name })
          .from(employees)
          .where(eq(employees.id, updated.employeeId))
          .limit(1),
      ]);

      return formatSale(updated, {
        customerName,
        employeeName: emp?.name ?? null,
        lines,
      });
    });
  },
};
