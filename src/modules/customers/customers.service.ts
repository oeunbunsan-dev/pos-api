import { and, count, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { BadRequestError, NotFoundError } from '@/common/errors/app-error';
import { parsePagination } from '@/common/utils/response';
import { db } from '@/db';
import {
  type Customer,
  customerDebtLedger,
  customers,
  employees,
  type SaleLine,
  type SalePaymentMethod,
  type SaleStatus,
  saleLines,
  sales,
} from '@/db/schema';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatCustomer(c: Customer) {
  return {
    id: c.id,
    personId: c.personId,
    name: c.name,
    phoneNumber: c.phoneNumber ?? c.phone ?? null,
    address1: c.address1 ?? c.address ?? null,
    location: c.location,
    avatarUrl: c.avatarUrl ?? null,
    email: c.email ?? null,
    loyaltyPoints: c.loyaltyPoints,
    debtBalance: Number(c.debtBalance ?? 0),
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

export const customersService = {
  async list(filters: { page?: number; limit?: number; search?: string; location?: string }) {
    const { page, limit, offset } = parsePagination(filters.page ?? 1, filters.limit ?? 9);

    const conditions = [];
    const term = filters.search?.trim();
    if (term) {
      conditions.push(
        or(
          ilike(customers.name, `%${term}%`),
          ilike(customers.phoneNumber, `%${term}%`),
          ilike(customers.phone, `%${term}%`),
          ilike(customers.address1, `%${term}%`),
          ilike(customers.address, `%${term}%`),
          sql`CAST(${customers.personId} AS TEXT) ILIKE ${`%${term}%`}`,
        ),
      );
    }

    if (filters.location?.trim()) {
      conditions.push(eq(customers.location, filters.location.trim()));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, [{ total }]] = await Promise.all([
      db
        .select()
        .from(customers)
        .where(where)
        .orderBy(desc(customers.createdAt))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() }).from(customers).where(where),
    ]);

    return {
      items: rows.map(formatCustomer),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async getById(id: string) {
    const customer = await db.query.customers.findFirst({
      where: eq(customers.id, id),
    });
    if (!customer) {
      throw new NotFoundError('Customer not found');
    }
    return formatCustomer(customer);
  },

  async create(input: {
    name: string;
    phoneNumber?: string | null;
    address1?: string | null;
    location?: string;
    avatarUrl?: string | null;
    email?: string | null;
    phone?: string | null;
    address?: string | null;
  }) {
    const phoneVal = input.phoneNumber?.trim() || input.phone?.trim() || null;
    const addressVal = input.address1?.trim() || input.address?.trim() || null;

    const [created] = await db
      .insert(customers)
      .values({
        name: input.name.trim(),
        phoneNumber: phoneVal,
        phone: phoneVal,
        address1: addressVal,
        address: addressVal,
        location: input.location?.trim() || 'Phnom Penh',
        avatarUrl: input.avatarUrl?.trim() || null,
        email: input.email?.trim().toLowerCase() || null,
      })
      .returning();
    return formatCustomer(created);
  },

  async update(
    id: string,
    input: {
      name?: string;
      phoneNumber?: string | null;
      address1?: string | null;
      location?: string;
      avatarUrl?: string | null;
      email?: string | null;
      phone?: string | null;
      address?: string | null;
    },
  ) {
    const updates: Partial<typeof customers.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (input.name !== undefined) updates.name = input.name.trim();
    if (input.phoneNumber !== undefined || input.phone !== undefined) {
      const phoneVal = (input.phoneNumber ?? input.phone)?.trim() || null;
      updates.phoneNumber = phoneVal;
      updates.phone = phoneVal;
    }
    if (input.address1 !== undefined || input.address !== undefined) {
      const addressVal = (input.address1 ?? input.address)?.trim() || null;
      updates.address1 = addressVal;
      updates.address = addressVal;
    }
    if (input.location !== undefined) updates.location = input.location.trim();
    if (input.avatarUrl !== undefined) updates.avatarUrl = input.avatarUrl?.trim() || null;
    if (input.email !== undefined) updates.email = input.email?.trim().toLowerCase() || null;

    const [updated] = await db
      .update(customers)
      .set(updates)
      .where(eq(customers.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError('Customer not found');
    }
    return formatCustomer(updated);
  },

  async remove(id: string) {
    const [deleted] = await db.delete(customers).where(eq(customers.id, id)).returning();
    if (!deleted) {
      throw new NotFoundError('Customer not found');
    }
    return deleted;
  },

  async bulkRemove(ids: string[]) {
    const deleted = await db
      .delete(customers)
      .where(inArray(customers.id, ids))
      .returning({ id: customers.id });
    return { deletedCount: deleted.length, ids: deleted.map((d) => d.id) };
  },

  async getPurchaseHistory(
    customerId: string,
    filters: { page?: number; limit?: number; status?: SaleStatus } = {},
  ) {
    const [customer] = await db
      .select()
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1);
    if (!customer) {
      throw new NotFoundError('Customer not found');
    }

    const { page, limit, offset } = parsePagination(filters.page ?? 1, filters.limit ?? 20);
    const conditions = [eq(sales.customerId, customerId)];
    if (filters.status) {
      conditions.push(eq(sales.status, filters.status));
    }
    const where = and(...conditions);

    const [saleRows, [{ total }], allCustomerSales] = await Promise.all([
      db
        .select({
          sale: sales,
          employeeName: employees.name,
        })
        .from(sales)
        .leftJoin(employees, eq(sales.employeeId, employees.id))
        .where(where)
        .orderBy(desc(sales.createdAt))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() }).from(sales).where(where),
      db
        .select({
          id: sales.id,
          status: sales.status,
          total: sales.total,
          paid: sales.paid,
          createdAt: sales.createdAt,
        })
        .from(sales)
        .where(eq(sales.customerId, customerId))
        .orderBy(desc(sales.createdAt)),
    ]);

    const completedSaleIds = allCustomerSales
      .filter((s) => s.status === 'completed')
      .map((s) => s.id);

    const [pageLines, completedItemTotals] = await Promise.all([
      saleRows.length > 0
        ? db
            .select()
            .from(saleLines)
            .where(inArray(saleLines.saleId, saleRows.map((r) => r.sale.id)))
        : Promise.resolve([] as SaleLine[]),
      completedSaleIds.length > 0
        ? db
            .select({
              totalQty: sql<number>`coalesce(sum(${saleLines.quantity}), 0)::int`,
            })
            .from(saleLines)
            .where(inArray(saleLines.saleId, completedSaleIds))
        : Promise.resolve([{ totalQty: 0 }]),
    ]);

    const linesBySaleId = new Map<string, SaleLine[]>();
    for (const line of pageLines) {
      const list = linesBySaleId.get(line.saleId) ?? [];
      list.push(line);
      linesBySaleId.set(line.saleId, list);
    }

    let completedOrders = 0;
    let refundedOrders = 0;
    let totalSpent = 0;
    let totalPaid = 0;

    for (const s of allCustomerSales) {
      if (s.status === 'completed') {
        completedOrders += 1;
        totalSpent = round2(totalSpent + Number(s.total));
        totalPaid = round2(totalPaid + Number(s.paid));
      } else if (s.status === 'refunded') {
        refundedOrders += 1;
      }
    }

    return {
      customer: formatCustomer(customer),
      summary: {
        totalOrders: allCustomerSales.length,
        completedOrders,
        refundedOrders,
        totalSpent,
        totalPaid,
        totalItemsBought: completedItemTotals[0]?.totalQty ?? 0,
        lastPurchaseAt: allCustomerSales[0]?.createdAt ?? null,
      },
      sales: saleRows.map(({ sale, employeeName }) => ({
        id: sale.id,
        invoiceNo: sale.invoiceNo,
        employeeId: sale.employeeId,
        employeeName: employeeName ?? null,
        paymentMethod: sale.paymentMethod,
        subtotal: Number(sale.subtotal),
        discountPercent: Number(sale.discountPercent),
        discountAmount: Number(sale.discountAmount),
        total: Number(sale.total),
        khrRate: sale.khrRate,
        totalKhr: sale.totalKhr,
        paid: Number(sale.paid),
        remainingDebt: Number(sale.remainingDebt ?? 0),
        change: Number(sale.change),
        status: sale.status,
        createdAt: sale.createdAt,
        lines: (linesBySaleId.get(sale.id) ?? []).map((line) => ({
          id: line.id,
          itemId: line.itemId,
          itemName: line.itemName,
          unitName: line.unitName,
          conversionFactor: line.conversionFactor,
          unitPrice: Number(line.unitPrice),
          quantity: line.quantity,
          baseQuantity: line.baseQuantity,
          lineTotal: Number(line.lineTotal),
        })),
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async getDebtHistory(customerId: string) {
    const [customer] = await db
      .select()
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1);
    if (!customer) {
      throw new NotFoundError('Customer not found');
    }

    const rows = await db
      .select({
        entry: customerDebtLedger,
        invoiceNo: sales.invoiceNo,
        employeeName: employees.name,
      })
      .from(customerDebtLedger)
      .leftJoin(sales, eq(customerDebtLedger.saleId, sales.id))
      .leftJoin(employees, eq(customerDebtLedger.employeeId, employees.id))
      .where(eq(customerDebtLedger.customerId, customerId))
      .orderBy(desc(customerDebtLedger.createdAt))
      .limit(100);

    return {
      customer: formatCustomer(customer),
      entries: rows.map((r) => ({
        id: r.entry.id,
        customerId: r.entry.customerId,
        saleId: r.entry.saleId ?? null,
        invoiceNo: r.invoiceNo ?? null,
        employeeId: r.entry.employeeId ?? null,
        employeeName: r.employeeName ?? null,
        type: r.entry.type,
        amount: Number(r.entry.amount),
        balanceBefore: Number(r.entry.balanceBefore),
        balanceAfter: Number(r.entry.balanceAfter),
        paymentMethod: r.entry.paymentMethod ?? 'cash',
        note: r.entry.note ?? null,
        createdAt: r.entry.createdAt,
      })),
    };
  },

  async recordRepayment(
    customerId: string,
    input: {
      amount: number;
      paymentMethod?: SalePaymentMethod;
      note?: string;
      employeeId?: string | null;
    },
  ) {
    const amount = round2(input.amount);
    if (amount <= 0) {
      throw new BadRequestError('Repayment amount must be greater than 0');
    }

    return db.transaction(async (tx) => {
      const [customer] = await tx
        .select()
        .from(customers)
        .where(eq(customers.id, customerId))
        .limit(1);
      if (!customer) {
        throw new NotFoundError('Customer not found');
      }

      const balanceBefore = round2(Number(customer.debtBalance ?? 0));
      if (balanceBefore <= 0) {
        throw new BadRequestError('Customer has no outstanding debt balance');
      }

      const appliedAmount = round2(Math.min(amount, balanceBefore));
      const balanceAfter = round2(Math.max(0, balanceBefore - appliedAmount));
      const change = round2(Math.max(0, amount - balanceBefore));

      const [updatedCustomer] = await tx
        .update(customers)
        .set({
          debtBalance: balanceAfter.toFixed(2),
          updatedAt: new Date(),
        })
        .where(eq(customers.id, customerId))
        .returning();

      const [ledgerEntry] = await tx
        .insert(customerDebtLedger)
        .values({
          customerId,
          saleId: null,
          employeeId: input.employeeId ?? null,
          type: 'repayment',
          amount: appliedAmount.toFixed(2),
          balanceBefore: balanceBefore.toFixed(2),
          balanceAfter: balanceAfter.toFixed(2),
          paymentMethod: input.paymentMethod ?? 'cash',
          note: input.note?.trim() || 'Debt repayment',
        })
        .returning();

      return {
        customer: formatCustomer(updatedCustomer),
        entry: {
          id: ledgerEntry.id,
          customerId: ledgerEntry.customerId,
          saleId: ledgerEntry.saleId ?? null,
          invoiceNo: null,
          employeeId: ledgerEntry.employeeId ?? null,
          employeeName: null,
          type: ledgerEntry.type,
          amount: Number(ledgerEntry.amount),
          balanceBefore: Number(ledgerEntry.balanceBefore),
          balanceAfter: Number(ledgerEntry.balanceAfter),
          paymentMethod: ledgerEntry.paymentMethod ?? 'cash',
          note: ledgerEntry.note ?? null,
          createdAt: ledgerEntry.createdAt,
        },
        change,
      };
    });
  },
};
