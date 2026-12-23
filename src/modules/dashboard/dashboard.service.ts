import { and, asc, count, eq, gt, gte, isNotNull, lt, lte } from 'drizzle-orm';
import { BadRequestError } from '@/common/errors/app-error';
import { telegramService } from '@/common/services/telegram.service';
import { db } from '@/db';
import { customers, items, sales, storeSettings } from '@/db/schema';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function formatTrend(current: number, previous: number): string {
  if (previous === 0) {
    return current > 0 ? '+100.0%' : '+0.0%';
  }
  const pct = ((current - previous) / previous) * 100;
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

export const dashboardService = {
  async getSummary() {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

    const [
      [{ totalSales }],
      [{ recentSales }],
      [{ previousSales }],
      [{ totalCustomers }],
      [{ recentCustomers }],
      [{ previousCustomers }],
      [{ totalItems }],
      [{ newItemsCount }],
      [{ totalItemKits }],
    ] = await Promise.all([
      db.select({ totalSales: count() }).from(sales).where(eq(sales.status, 'completed')),
      db
        .select({ recentSales: count() })
        .from(sales)
        .where(and(eq(sales.status, 'completed'), gte(sales.createdAt, thirtyDaysAgo))),
      db
        .select({ previousSales: count() })
        .from(sales)
        .where(
          and(
            eq(sales.status, 'completed'),
            gte(sales.createdAt, sixtyDaysAgo),
            lt(sales.createdAt, thirtyDaysAgo),
          ),
        ),
      db.select({ totalCustomers: count() }).from(customers),
      db
        .select({ recentCustomers: count() })
        .from(customers)
        .where(gte(customers.createdAt, thirtyDaysAgo)),
      db
        .select({ previousCustomers: count() })
        .from(customers)
        .where(
          and(gte(customers.createdAt, sixtyDaysAgo), lt(customers.createdAt, thirtyDaysAgo)),
        ),
      db.select({ totalItems: count() }).from(items),
      db
        .select({ newItemsCount: count() })
        .from(items)
        .where(gte(items.createdAt, thirtyDaysAgo)),
      db.select({ totalItemKits: count() }).from(items).where(eq(items.isKit, true)),
    ]);

    return {
      totalSales,
      totalSalesTrend: formatTrend(recentSales, previousSales),
      totalCustomers,
      totalCustomersTrend: formatTrend(recentCustomers, previousCustomers),
      totalItems,
      newItemsCount,
      totalItemKits,
    };
  },

  async getSalesChart(period: 'month' | 'week' = 'month') {
    const now = new Date();
    const buckets: Array<{ key: string; label: string; sales: number; orders: number }> = [];
    let startDate: Date;

    if (period === 'week') {
      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
      for (let i = 0; i < 7; i++) {
        const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        buckets.push({
          key,
          label: dayNames[d.getDay()],
          sales: 0,
          orders: 0,
        });
      }
    } else {
      const year = now.getFullYear();
      const month = now.getMonth();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      startDate = new Date(year, month, 1);
      for (let day = 1; day <= daysInMonth; day++) {
        const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        buckets.push({
          key,
          label: String(day).padStart(2, '0'),
          sales: 0,
          orders: 0,
        });
      }
    }

    const bucketMap = new Map(buckets.map((b) => [b.key, b]));

    const rows = await db
      .select({
        total: sales.total,
        createdAt: sales.createdAt,
      })
      .from(sales)
      .where(and(eq(sales.status, 'completed'), gte(sales.createdAt, startDate)));

    for (const row of rows) {
      const d = new Date(row.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const bucket = bucketMap.get(key);
      if (bucket) {
        bucket.sales = round2(bucket.sales + Number(row.total));
        bucket.orders += 1;
      }
    }

    const data = buckets.map(({ label, sales: s, orders }) => ({
      label,
      sales: s,
      orders,
    }));

    const totalRevenue = round2(data.reduce((sum, d) => sum + d.sales, 0));
    let peak = data[0] ?? { label: '01', sales: 0, orders: 0 };
    for (const point of data) {
      if (point.sales > peak.sales) {
        peak = point;
      }
    }

    return {
      period,
      totalRevenue,
      peak,
      data,
    };
  },

  async getStockAlerts(limit = 8) {
    const [
      [{ outOfStockCount }],
      [{ lowStockCount }],
      alertRows,
    ] = await Promise.all([
      db.select({ outOfStockCount: count() }).from(items).where(eq(items.quantity, 0)),
      db
        .select({ lowStockCount: count() })
        .from(items)
        .where(and(gt(items.quantity, 0), lte(items.quantity, items.lowStockThreshold))),
      db
        .select({
          id: items.id,
          name: items.name,
          upc: items.upc,
          categoryFullPath: items.categoryFullPath,
          quantity: items.quantity,
          lowStockThreshold: items.lowStockThreshold,
          imageUrl: items.imageUrl,
        })
        .from(items)
        .where(and(isNotNull(items.quantity), lte(items.quantity, items.lowStockThreshold)))
        .orderBy(asc(items.quantity), asc(items.name))
        .limit(limit),
    ]);

    return {
      outOfStockCount,
      lowStockCount,
      items: alertRows.map((row) => ({
        id: row.id,
        name: row.name,
        upc: row.upc ?? null,
        categoryFullPath: row.categoryFullPath,
        quantity: row.quantity ?? 0,
        lowStockThreshold: row.lowStockThreshold,
        imageUrl: row.imageUrl ?? null,
        status: (row.quantity ?? 0) === 0 ? ('out_of_stock' as const) : ('low_stock' as const),
      })),
    };
  },

  async sendStockAlertsToTelegram() {
    if (!telegramService.isConfigured()) {
      throw new BadRequestError(
        'Telegram is not configured. Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in pos-api/.env.',
      );
    }

    const [alerts, [settings]] = await Promise.all([
      this.getStockAlerts(30),
      db
        .select({ storeName: storeSettings.storeName })
        .from(storeSettings)
        .where(eq(storeSettings.id, 'default'))
        .limit(1),
    ]);

    const result = await telegramService.sendStockSummary({
      storeName: settings?.storeName,
      outOfStockCount: alerts.outOfStockCount,
      lowStockCount: alerts.lowStockCount,
      items: alerts.items,
    });

    if (!result.ok) {
      throw new BadRequestError(
        `Failed to send Telegram alert: ${result.error ?? 'Unknown error'}`,
      );
    }

    return {
      sent: true,
      outOfStockCount: alerts.outOfStockCount,
      lowStockCount: alerts.lowStockCount,
      message: 'Stock alerts sent to Telegram',
    };
  },
};
