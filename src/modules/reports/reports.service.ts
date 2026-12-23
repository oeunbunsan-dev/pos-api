import { and, count, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { parsePagination } from '@/common/utils/response';
import { db } from '@/db';
import { customers, items, type SalePaymentMethod, saleLines, sales } from '@/db/schema';

export type ReportRange = 'today' | 'week' | 'month' | 'year';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function resolveDateRange(range: ReportRange = 'week', from?: string, to?: string) {
  const now = new Date();
  let start: Date;
  let end: Date = to ? new Date(to) : now;

  if (Number.isNaN(end.getTime())) {
    end = now;
  }

  if (from) {
    const parsedFrom = new Date(from);
    if (!Number.isNaN(parsedFrom.getTime())) {
      start = parsedFrom;
      return { start, end };
    }
  }

  if (range === 'today') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  } else if (range === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  } else if (range === 'year') {
    start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
  } else {
    // week (last 7 days)
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
  }

  return { start, end };
}

export const reportsService = {
  async getOverview(params: { range?: ReportRange; from?: string; to?: string }) {
    const range = params.range ?? 'week';
    const { start, end } = resolveDateRange(range, params.from, params.to);

    const completedSales = await db
      .select()
      .from(sales)
      .where(
        and(
          eq(sales.status, 'completed'),
          gte(sales.createdAt, start),
          lte(sales.createdAt, end),
        ),
      );

    const saleIds = completedSales.map((s) => s.id);
    const lines =
      saleIds.length > 0
        ? await db.select().from(saleLines).where(inArray(saleLines.saleId, saleIds))
        : [];

    const profitBySaleId = new Map<string, number>();
    for (const line of lines) {
      profitBySaleId.set(
        line.saleId,
        round2((profitBySaleId.get(line.saleId) ?? 0) + Number(line.lineProfit)),
      );
    }

    let grossSales = 0;
    let netProfit = 0;
    const transactions = completedSales.length;

    // Build chart buckets
    const buckets = new Map<string, { label: string; revenue: number; profit: number }>();
    const monthNames = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    if (range === 'year' && !params.from) {
      for (let m = 0; m < 12; m++) {
        buckets.set(String(m), { label: monthNames[m], revenue: 0, profit: 0 });
      }
    } else if (range === 'today' && !params.from) {
      for (let h = 0; h < 24; h += 3) {
        const key = String(Math.floor(h / 3));
        buckets.set(key, {
          label: `${String(h).padStart(2, '0')}:00`,
          revenue: 0,
          profit: 0,
        });
      }
    } else {
      const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
      while (cursor <= endDay) {
        const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
        const label =
          range === 'week' && !params.from
            ? dayNames[cursor.getDay()]
            : `${String(cursor.getMonth() + 1).padStart(2, '0')}/${String(cursor.getDate()).padStart(2, '0')}`;
        buckets.set(key, { label, revenue: 0, profit: 0 });
        cursor.setDate(cursor.getDate() + 1);
      }
    }

    for (const sale of completedSales) {
      const revenue = Number(sale.total);
      const profit = profitBySaleId.get(sale.id) ?? 0;
      grossSales = round2(grossSales + revenue);
      netProfit = round2(netProfit + profit);

      const d = new Date(sale.createdAt);
      let key: string;
      if (range === 'year' && !params.from) {
        key = String(d.getMonth());
      } else if (range === 'today' && !params.from) {
        key = String(Math.floor(d.getHours() / 3));
      } else {
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }

      const bucket = buckets.get(key);
      if (bucket) {
        bucket.revenue = round2(bucket.revenue + revenue);
        bucket.profit = round2(bucket.profit + profit);
      }
    }

    const avgOrderValue = transactions > 0 ? round2(grossSales / transactions) : 0;
    const profitMargin = grossSales > 0 ? round2((netProfit / grossSales) * 100) : 0;

    return {
      grossSales,
      netProfit,
      transactions,
      avgOrderValue,
      profitMargin,
      chart: Array.from(buckets.values()),
    };
  },

  async getSalesReport(params: {
    range?: ReportRange;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }) {
    const { start, end } = resolveDateRange(params.range ?? 'week', params.from, params.to);
    const { page, limit, offset } = parsePagination(params.page ?? 1, params.limit ?? 20);

    const where = and(gte(sales.createdAt, start), lte(sales.createdAt, end));

    const [rows, [{ total }]] = await Promise.all([
      db
        .select({
          sale: sales,
          customerName: customers.name,
        })
        .from(sales)
        .leftJoin(customers, eq(sales.customerId, customers.id))
        .where(where)
        .orderBy(desc(sales.createdAt))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() }).from(sales).where(where),
    ]);

    const saleIds = rows.map((r) => r.sale.id);
    const lines =
      saleIds.length > 0
        ? await db.select().from(saleLines).where(inArray(saleLines.saleId, saleIds))
        : [];

    const statsBySaleId = new Map<string, { itemsCount: number; profit: number }>();
    for (const line of lines) {
      const current = statsBySaleId.get(line.saleId) ?? { itemsCount: 0, profit: 0 };
      current.itemsCount += line.quantity;
      current.profit = round2(current.profit + Number(line.lineProfit));
      statsBySaleId.set(line.saleId, current);
    }

    const data = rows.map((r) => {
      const stats = statsBySaleId.get(r.sale.id) ?? { itemsCount: 0, profit: 0 };
      return {
        id: r.sale.id,
        invoiceNo: r.sale.invoiceNo,
        dateTime: r.sale.createdAt,
        customer: r.customerName ?? 'Walk-in Customer',
        itemsCount: stats.itemsCount,
        paymentMethod: r.sale.paymentMethod,
        total: Number(r.sale.total),
        profit: stats.profit,
        status: r.sale.status,
      };
    });

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async getItemsReport(params: { range?: ReportRange; from?: string; to?: string }) {
    const { start, end } = resolveDateRange(params.range ?? 'week', params.from, params.to);

    const rows = await db
      .select({
        itemId: saleLines.itemId,
        itemName: saleLines.itemName,
        category: items.categoryFullPath,
        quantity: saleLines.quantity,
        baseQuantity: saleLines.baseQuantity,
        unitCost: saleLines.unitCost,
        lineTotal: saleLines.lineTotal,
        lineProfit: saleLines.lineProfit,
      })
      .from(saleLines)
      .innerJoin(sales, eq(saleLines.saleId, sales.id))
      .leftJoin(items, eq(saleLines.itemId, items.id))
      .where(
        and(
          eq(sales.status, 'completed'),
          gte(sales.createdAt, start),
          lte(sales.createdAt, end),
        ),
      );

    const aggMap = new Map<
      string,
      {
        itemId: string | null;
        name: string;
        category: string;
        qtySold: number;
        revenue: number;
        cost: number;
        profit: number;
      }
    >();

    for (const row of rows) {
      const key = row.itemId ?? row.itemName;
      const existing = aggMap.get(key) ?? {
        itemId: row.itemId,
        name: row.itemName,
        category: row.category ?? 'Uncategorized',
        qtySold: 0,
        revenue: 0,
        cost: 0,
        profit: 0,
      };
      existing.qtySold += row.baseQuantity;
      existing.revenue = round2(existing.revenue + Number(row.lineTotal));
      existing.cost = round2(existing.cost + Number(row.unitCost) * row.quantity);
      existing.profit = round2(existing.profit + Number(row.lineProfit));
      aggMap.set(key, existing);
    }

    const data = Array.from(aggMap.values()).sort((a, b) => b.revenue - a.revenue);
    return { data };
  },

  async getPaymentsReport(params: { range?: ReportRange; from?: string; to?: string }) {
    const { start, end } = resolveDateRange(params.range ?? 'week', params.from, params.to);

    const completedSales = await db
      .select({
        paymentMethod: sales.paymentMethod,
        total: sales.total,
      })
      .from(sales)
      .where(
        and(
          eq(sales.status, 'completed'),
          gte(sales.createdAt, start),
          lte(sales.createdAt, end),
        ),
      );

    const methods: SalePaymentMethod[] = ['cash', 'khqr', 'card'];
    const map = new Map<SalePaymentMethod, { transactions: number; total: number }>();
    for (const m of methods) {
      map.set(m, { transactions: 0, total: 0 });
    }

    let grandTotal = 0;
    for (const sale of completedSales) {
      const entry = map.get(sale.paymentMethod);
      const amount = Number(sale.total);
      grandTotal = round2(grandTotal + amount);
      if (entry) {
        entry.transactions += 1;
        entry.total = round2(entry.total + amount);
      }
    }

    const data = methods.map((paymentMethod) => {
      const entry = map.get(paymentMethod)!;
      const share = grandTotal > 0 ? round2((entry.total / grandTotal) * 100) : 0;
      return {
        paymentMethod,
        transactions: entry.transactions,
        total: entry.total,
        share,
      };
    });

    return { data };
  },
};
