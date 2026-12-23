import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { createApp } from '@/app';
import { checkDatabaseConnection, closeDatabaseConnection } from '@/db';

const app = createApp();
let dbAvailable = false;
let accessToken = '';
let refreshToken = '';

function authHeaders(token = accessToken) {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

describe('POS API End-to-End Integration', () => {
  beforeAll(async () => {
    dbAvailable = await checkDatabaseConnection();
  });

  afterAll(async () => {
    await closeDatabaseConnection();
  });

  it('CORS allows http://localhost:3000 with Authorization and Content-Type', async () => {
    const res = await app.handle(
      new Request('http://localhost/api/v1/auth/login', {
        method: 'OPTIONS',
        headers: {
          Origin: 'http://localhost:3000',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Authorization, Content-Type',
        },
      }),
    );
    expect([200, 204]).toContain(res.status);
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
  });

  it('POST /api/v1/auth/login authenticates seeded admin', async () => {
    if (!dbAvailable) return;
    const res = await app.handle(
      new Request('http://localhost/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'admin@pos.local',
          password: 'Admin123!',
        }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      accessToken: string;
      refreshToken: string;
      user: { id: string; username: string; role: string; permissions: string[] };
    };
    expect(typeof body.accessToken).toBe('string');
    expect(typeof body.refreshToken).toBe('string');
    expect(body.user.role).toBe('admin');
    expect(body.user.permissions).toContain('sales');

    accessToken = body.accessToken;
    refreshToken = body.refreshToken;
  });

  it('GET /api/v1/auth/me returns authenticated employee profile', async () => {
    if (!dbAvailable) return;
    const res = await app.handle(
      new Request('http://localhost/api/v1/auth/me', {
        headers: authHeaders(),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { email: string; role: string; permissions: string[] };
    expect(body.email).toBe('admin@pos.local');
    expect(body.role).toBe('admin');
  });

  it('POST /api/v1/auth/refresh rotates refresh token', async () => {
    if (!dbAvailable) return;
    const res = await app.handle(
      new Request('http://localhost/api/v1/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { accessToken: string; refreshToken: string };
    expect(typeof body.accessToken).toBe('string');
    expect(typeof body.refreshToken).toBe('string');
    accessToken = body.accessToken;
    refreshToken = body.refreshToken;
  });

  it('GET /api/v1/dashboard/summary & sales-chart return expected KPIs and chart data', async () => {
    if (!dbAvailable) return;
    const summaryRes = await app.handle(
      new Request('http://localhost/api/v1/dashboard/summary', {
        headers: authHeaders(),
      }),
    );
    expect(summaryRes.status).toBe(200);
    const summary = (await summaryRes.json()) as Record<string, unknown>;
    expect(typeof summary.totalSales).toBe('number');
    expect(typeof summary.totalCustomers).toBe('number');
    expect(typeof summary.totalItems).toBe('number');
    expect(typeof summary.totalItemKits).toBe('number');

    const chartRes = await app.handle(
      new Request('http://localhost/api/v1/dashboard/sales-chart?period=week', {
        headers: authHeaders(),
      }),
    );
    expect(chartRes.status).toBe(200);
    const chart = (await chartRes.json()) as {
      period: string;
      totalRevenue: number;
      peak: { label: string; sales: number; orders: number };
      data: Array<{ label: string; sales: number; orders: number }>;
    };
    expect(chart.period).toBe('week');
    expect(chart.data.length).toBe(7);
  });

  it('GET /api/v1/customers, /items, /categories, /suppliers, /employees return paginated lists', async () => {
    if (!dbAvailable) return;
    for (const path of [
      '/api/v1/customers?page=1&limit=9',
      '/api/v1/items?page=1&limit=9&field=all',
      '/api/v1/suppliers?page=1&limit=8',
      '/api/v1/employees?page=1&limit=8',
    ]) {
      const res = await app.handle(
        new Request(`http://localhost${path}`, { headers: authHeaders() }),
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        data: unknown[];
        meta: { total: number; page: number; limit: number; totalPages: number };
      };
      expect(Array.isArray(body.data)).toBe(true);
      expect(typeof body.meta.total).toBe('number');
    }

    const catRes = await app.handle(
      new Request('http://localhost/api/v1/categories', { headers: authHeaders() }),
    );
    expect(catRes.status).toBe(200);
  });

  it('GET /api/v1/items/upc/:upc and POST /api/v1/items/generate-upc support barcode scanning', async () => {
    if (!dbAvailable) return;
    const lookupRes = await app.handle(
      new Request('http://localhost/api/v1/items/upc/885100000001', { headers: authHeaders() }),
    );
    expect(lookupRes.status).toBe(200);
    const lookupBody = (await lookupRes.json()) as { data: { upc: string } };
    expect(lookupBody.data.upc).toBe('885100000001');

    const missRes = await app.handle(
      new Request('http://localhost/api/v1/items/upc/9999999999999', { headers: authHeaders() }),
    );
    expect(missRes.status).toBe(404);

    const genRes = await app.handle(
      new Request('http://localhost/api/v1/items/generate-upc', {
        method: 'POST',
        headers: authHeaders(),
      }),
    );
    expect(genRes.status).toBe(200);
    const genBody = (await genRes.json()) as { data: { upc: string; format: string } };
    expect(genBody.data.format).toBe('EAN-13');
    expect(genBody.data.upc).toMatch(/^20\d{11}$/);
  });

  it('POST /api/v1/items/:id/duplicate copies item and clears UPC', async () => {
    if (!dbAvailable) return;
    const listRes = await app.handle(
      new Request('http://localhost/api/v1/items?limit=1', { headers: authHeaders() }),
    );
    const listBody = (await listRes.json()) as { data: Array<{ id: string; name: string }> };
    const target = listBody.data[0];

    const dupRes = await app.handle(
      new Request(`http://localhost/api/v1/items/${target.id}/duplicate`, {
        method: 'POST',
        headers: authHeaders(),
      }),
    );
    expect(dupRes.status).toBe(201);
    const dupBody = (await dupRes.json()) as {
      data: { id: string; name: string; upc: string | null };
    };
    expect(dupBody.data.name).toBe(`${target.name} (Copy)`);
    expect(dupBody.data.upc).toBeNull();

    // Cleanup duplicated item
    const delRes = await app.handle(
      new Request(`http://localhost/api/v1/items/${dupBody.data.id}`, {
        method: 'DELETE',
        headers: authHeaders(),
      }),
    );
    expect(delRes.status).toBe(200);
  });

  it('POST /api/v1/sales deducts stock and POST /api/v1/sales/:id/refund restores stock', async () => {
    if (!dbAvailable) return;
    const itemsRes = await app.handle(
      new Request('http://localhost/api/v1/items?limit=20', { headers: authHeaders() }),
    );
    const itemsBody = (await itemsRes.json()) as {
      data: Array<{ id: string; sellingPrice: number; quantity: number | null }>;
    };
    const trackedItem = itemsBody.data.find((i) => i.quantity !== null && i.quantity >= 5)!;
    const initialQty = trackedItem.quantity!;

    const saleRes = await app.handle(
      new Request('http://localhost/api/v1/sales', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          customerId: null,
          paymentMethod: 'cash',
          discountPercent: 10,
          paid: trackedItem.sellingPrice * 2 + 10,
          lines: [{ itemId: trackedItem.id, quantity: 2 }],
        }),
      }),
    );
    expect(saleRes.status).toBe(201);
    const saleBody = (await saleRes.json()) as {
      data: { id: string; invoiceNo: string; status: string; lines: unknown[] };
    };
    expect(saleBody.data.status).toBe('completed');
    expect(saleBody.data.invoiceNo.startsWith('INV-')).toBe(true);
    expect(saleBody.data.lines.length).toBe(1);

    // Check stock decremented
    const afterSaleItemRes = await app.handle(
      new Request(`http://localhost/api/v1/items/${trackedItem.id}`, { headers: authHeaders() }),
    );
    const afterSaleItem = (await afterSaleItemRes.json()) as { data: { quantity: number } };
    expect(afterSaleItem.data.quantity).toBe(initialQty - 2);

    // Refund sale
    const refundRes = await app.handle(
      new Request(`http://localhost/api/v1/sales/${saleBody.data.id}/refund`, {
        method: 'POST',
        headers: authHeaders(),
      }),
    );
    expect(refundRes.status).toBe(200);
    const refundBody = (await refundRes.json()) as { data: { status: string } };
    expect(refundBody.data.status).toBe('refunded');

    // Check stock restored
    const afterRefundItemRes = await app.handle(
      new Request(`http://localhost/api/v1/items/${trackedItem.id}`, { headers: authHeaders() }),
    );
    const afterRefundItem = (await afterRefundItemRes.json()) as { data: { quantity: number } };
    expect(afterRefundItem.data.quantity).toBe(initialQty);
  });

  it('POST /api/v1/receivings updates item stock, costPrice, and supplier credit balance', async () => {
    if (!dbAvailable) return;
    const [supRes, itemsRes] = await Promise.all([
      app.handle(new Request('http://localhost/api/v1/suppliers?limit=1', { headers: authHeaders() })),
      app.handle(new Request('http://localhost/api/v1/items?limit=20', { headers: authHeaders() })),
    ]);
    const supplier = ((await supRes.json()) as { data: Array<{ id: string; balance: number }> })
      .data[0];
    const trackedItem = (
      (await itemsRes.json()) as {
        data: Array<{ id: string; costPrice: number; quantity: number | null }>;
      }
    ).data.find((i) => i.quantity !== null)!;

    const startQty = trackedItem.quantity!;
    const startBalance = supplier.balance;

    // Receive 5 units on credit
    const recRes = await app.handle(
      new Request('http://localhost/api/v1/receivings', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          mode: 'receive',
          supplierId: supplier.id,
          paymentType: 'credit',
          notes: 'Integration test receive',
          lines: [{ itemId: trackedItem.id, unitCost: trackedItem.costPrice, quantity: 5 }],
        }),
      }),
    );
    expect(recRes.status).toBe(201);

    // Return 5 units on credit to restore state
    const retRes = await app.handle(
      new Request('http://localhost/api/v1/receivings', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          mode: 'return',
          supplierId: supplier.id,
          paymentType: 'credit',
          notes: 'Integration test return',
          lines: [{ itemId: trackedItem.id, unitCost: trackedItem.costPrice, quantity: 5 }],
        }),
      }),
    );
    expect(retRes.status).toBe(201);

    const [checkSup, checkItem] = await Promise.all([
      app.handle(
        new Request(`http://localhost/api/v1/suppliers/${supplier.id}`, {
          headers: authHeaders(),
        }),
      ),
      app.handle(
        new Request(`http://localhost/api/v1/items/${trackedItem.id}`, {
          headers: authHeaders(),
        }),
      ),
    ]);
    expect(((await checkSup.json()) as { data: { balance: number } }).data.balance).toBe(
      startBalance,
    );
    expect(((await checkItem.json()) as { data: { quantity: number } }).data.quantity).toBe(
      startQty,
    );
  });

  it('GET /api/v1/reports/* returns overview, sales, items, and payments analytics', async () => {
    if (!dbAvailable) return;
    const overviewRes = await app.handle(
      new Request('http://localhost/api/v1/reports/overview?range=week', {
        headers: authHeaders(),
      }),
    );
    expect(overviewRes.status).toBe(200);
    const overview = (await overviewRes.json()) as {
      grossSales: number;
      netProfit: number;
      transactions: number;
      chart: unknown[];
    };
    expect(typeof overview.grossSales).toBe('number');
    expect(Array.isArray(overview.chart)).toBe(true);

    for (const ep of ['sales', 'items', 'payments']) {
      const res = await app.handle(
        new Request(`http://localhost/api/v1/reports/${ep}?range=week`, {
          headers: authHeaders(),
        }),
      );
      expect(res.status).toBe(200);
    }
  });

  it('GET & PATCH /api/v1/settings reads and updates store settings', async () => {
    if (!dbAvailable) return;
    const getRes = await app.handle(
      new Request('http://localhost/api/v1/settings', { headers: authHeaders() }),
    );
    expect(getRes.status).toBe(200);
    const original = (await getRes.json()) as {
      locale: string;
      khmerFont: string;
      englishFont: string;
      khrRate: number;
    };
    expect(original.locale).toBe('km');

    const patchRes = await app.handle(
      new Request('http://localhost/api/v1/settings', {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ locale: 'en', englishFont: 'inter' }),
      }),
    );
    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()) as { locale: string; englishFont: string };
    expect(updated.locale).toBe('en');
    expect(updated.englishFont).toBe('inter');

    // Restore default settings
    await app.handle(
      new Request('http://localhost/api/v1/settings', {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({
          locale: original.locale,
          englishFont: original.englishFont,
        }),
      }),
    );
  });

  it('supports dynamic multi-unit items across barcode lookup, receiving, sales, and refunds', async () => {
    if (!dbAvailable) return;

    const suffix = Date.now().toString().slice(-6);
    const bottleBarcode = `209001${suffix}`;
    const boxBarcode = `209012${suffix}`;

    // 1. Create an item with dynamic units: 1 bottle (base) + 1 box (12 bottles)
    const createRes = await app.handle(
      new Request('http://localhost/api/v1/items', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          name: `Cooking Oil 1L Test ${suffix}`,
          categoryFullPath: 'Groceries',
          baseUnit: 'bottle',
          quantity: 10,
          units: [
            {
              unitName: 'bottle',
              conversionFactor: 1,
              barcode: bottleBarcode,
              costPrice: 2.0,
              sellingPrice: 2.5,
              isBaseUnit: true,
              isDefaultSale: true,
              isDefaultReceive: false,
            },
            {
              unitName: 'box',
              conversionFactor: 12,
              barcode: boxBarcode,
              costPrice: 22.0,
              sellingPrice: 28.0,
              isBaseUnit: false,
              isDefaultSale: false,
              isDefaultReceive: true,
            },
          ],
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      data: {
        id: string;
        baseUnit: string;
        quantity: number;
        units: Array<{ id: string; unitName: string; conversionFactor: number }>;
      };
    };
    const itemId = created.data.id;
    const bottleUnit = created.data.units.find((u) => u.unitName === 'bottle')!;
    const boxUnit = created.data.units.find((u) => u.unitName === 'box')!;
    expect(created.data.baseUnit).toBe('bottle');
    expect(created.data.units.length).toBe(2);
    expect(boxUnit.conversionFactor).toBe(12);

    try {
      // 2. Scanning the box barcode returns the item + matchedUnit = box
      const scanRes = await app.handle(
        new Request(`http://localhost/api/v1/items/upc/${boxBarcode}`, {
          headers: authHeaders(),
        }),
      );
      expect(scanRes.status).toBe(200);
      const scanned = (await scanRes.json()) as {
        data: { id: string; matchedUnit: { id: string; unitName: string; conversionFactor: number } };
      };
      expect(scanned.data.id).toBe(itemId);
      expect(scanned.data.matchedUnit.id).toBe(boxUnit.id);
      expect(scanned.data.matchedUnit.conversionFactor).toBe(12);

      // 3. Receive 2 boxes (2 * 12 = +24 bottles -> 10 + 24 = 34 bottles)
      const supRes = await app.handle(
        new Request('http://localhost/api/v1/suppliers?limit=1', { headers: authHeaders() }),
      );
      const supList = (await supRes.json()) as { data: Array<{ id: string }> };
      const supplierId = supList.data[0].id;

      const recRes = await app.handle(
        new Request('http://localhost/api/v1/receivings', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            mode: 'receive',
            supplierId,
            paymentType: 'cash',
            lines: [{ itemId, itemUnitId: boxUnit.id, unitCost: 22.0, quantity: 2 }],
          }),
        }),
      );
      expect(recRes.status).toBe(201);
      const rec = (await recRes.json()) as {
        data: { totalUnits: number; lines: Array<{ unitName: string; baseQuantity: number }> };
      };
      expect(rec.data.totalUnits).toBe(24);
      expect(rec.data.lines[0].unitName).toBe('box');
      expect(rec.data.lines[0].baseQuantity).toBe(24);

      // 4. Sell 1 box (12) + 3 bottles (3) = 15 bottles -> 34 - 15 = 19 bottles
      const saleRes = await app.handle(
        new Request('http://localhost/api/v1/sales', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            paymentMethod: 'cash',
            paid: 40,
            lines: [
              { itemId, itemUnitId: boxUnit.id, quantity: 1 },
              { itemId, itemUnitId: bottleUnit.id, quantity: 3 },
            ],
          }),
        }),
      );
      expect(saleRes.status).toBe(201);
      const sale = (await saleRes.json()) as {
        data: { id: string; total: number; lines: Array<{ unitName: string; baseQuantity: number }> };
      };
      expect(sale.data.total).toBe(35.5);
      expect(sale.data.lines.map((l) => l.baseQuantity)).toEqual([12, 3]);

      const afterSaleRes = await app.handle(
        new Request(`http://localhost/api/v1/items/${itemId}`, { headers: authHeaders() }),
      );
      const afterSale = (await afterSaleRes.json()) as { data: { quantity: number } };
      expect(afterSale.data.quantity).toBe(19);

      // 5. Refund restores full baseQuantity (19 + 15 = 34 bottles)
      const refundRes = await app.handle(
        new Request(`http://localhost/api/v1/sales/${sale.data.id}/refund`, {
          method: 'POST',
          headers: authHeaders(),
        }),
      );
      expect(refundRes.status).toBe(200);

      const afterRefundRes = await app.handle(
        new Request(`http://localhost/api/v1/items/${itemId}`, { headers: authHeaders() }),
      );
      const afterRefund = (await afterRefundRes.json()) as { data: { quantity: number } };
      expect(afterRefund.data.quantity).toBe(34);
    } finally {
      await app.handle(
        new Request(`http://localhost/api/v1/items/${itemId}`, {
          method: 'DELETE',
          headers: authHeaders(),
        }),
      );
    }
  });

  it('POST /api/v1/auth/logout invalidates refresh token', async () => {
    if (!dbAvailable) return;
    const logoutRes = await app.handle(
      new Request('http://localhost/api/v1/auth/logout', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ refreshToken }),
      }),
    );
    expect(logoutRes.status).toBe(200);

    // Refresh should now fail with 401
    const retryRes = await app.handle(
      new Request('http://localhost/api/v1/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      }),
    );
    expect(retryRes.status).toBe(401);
  });
});
