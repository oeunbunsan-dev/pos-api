import { Elysia } from 'elysia';
import { authPlugin, requireDynamicPermission } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import { auditLogsService, buildAuditContext } from '@/modules/audit-logs/audit-logs.service';
import {
  createHeldSaleSchema,
  createSaleSchema,
  heldSaleIdParamSchema,
  listSalesQuerySchema,
  repaySaleSchema,
  saleIdParamSchema,
} from './sales.schema';
import { salesService } from './sales.service';

const sampleReceipt = {
  id: '550e8400-e29b-41d4-a716-446655440040',
  invoiceNo: 'INV-2026-0007',
  customerId: null,
  customerName: 'Walk-in Customer',
  employeeId: '550e8400-e29b-41d4-a716-446655440000',
  employeeName: 'System Admin',
  paymentMethod: 'cash',
  subtotal: 44.0,
  discountPercent: 0,
  discountAmount: 0,
  total: 44.0,
  khrRate: 4100,
  totalKhr: 180400,
  paid: 50.0,
  change: 6.0,
  status: 'completed',
  createdAt: '2026-12-04T09:30:00.000Z',
  lines: [
    {
      id: '550e8400-e29b-41d4-a716-446655440041',
      saleId: '550e8400-e29b-41d4-a716-446655440040',
      itemId: '550e8400-e29b-41d4-a716-446655440010',
      itemName: 'សេរ៉ូមវីតាមីន C (Vitamin C Serum 30ml)',
      unitPrice: 22.0,
      unitCost: 12.5,
      quantity: 2,
      lineTotal: 44.0,
      lineProfit: 19.0,
    },
  ],
};

export const salesController = new Elysia({
  prefix: '/sales',
  tags: ['Sales'],
})
  .use(authPlugin)
  .post(
    '/',
    async ({ body, currentUser, request, set }) => {
      const cashier = await requireDynamicPermission(currentUser, 'sales', 'create');
      const receipt = await salesService.create({
        ...body,
        employeeId: cashier.sub,
      });
      await auditLogsService.record({
        ...buildAuditContext(request, cashier),
        action: 'sale.create',
        entityType: 'sale',
        entityId: receipt.id,
        summary: `Completed sale ${receipt.invoiceNo} ($${receipt.total.toFixed(2)}, ${receipt.paymentMethod})`,
        after: {
          invoiceNo: receipt.invoiceNo,
          total: receipt.total,
          discountPercent: receipt.discountPercent,
          discountAmount: receipt.discountAmount,
          paymentMethod: receipt.paymentMethod,
          lineCount: receipt.lines?.length ?? 0,
        },
      });
      set.status = 201;
      return { message: 'Sale completed', data: receipt };
    },
    {
      body: createSaleSchema,
      detail: {
        summary: 'Create a POS sale with atomic stock deduction and receipt',
        description:
          'Runs inside a database transaction: validates items & stock (when `quantity !== null`), computes totals, KHR conversion, change, and line profit, decrements stock, and generates a sequential `invoiceNo`.',
        responses: {
          201: jsonResponse('Sale completed', {
            message: 'Sale completed',
            data: sampleReceipt,
          }),
          400: errorResponses[400],
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  )
  .get(
    '/',
    async ({ query, currentUser }) => {
      await requireDynamicPermission(currentUser, 'sales', 'view');
      const { items, meta } = await salesService.list(query);
      return { data: items, meta };
    },
    {
      query: listSalesQuerySchema,
      detail: {
        summary: 'List sales with filters and pagination',
        responses: {
          200: jsonResponse('Paginated sales list', {
            data: [sampleReceipt],
            meta: { total: 6, page: 1, limit: 20, totalPages: 1 },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .get(
    '/held',
    async ({ currentUser }) => {
      await requireDynamicPermission(currentUser, 'sales', 'view');
      const items = await salesService.listHeldSales();
      return { data: items };
    },
    {
      detail: {
        summary: 'List all active paused/held sales',
        responses: {
          200: jsonResponse('Active paused sales', { data: [] }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .post(
    '/held',
    async ({ body, currentUser, request, set }) => {
      const cashier = await requireDynamicPermission(currentUser, 'sales', 'create');
      const held = await salesService.holdSale({
        ...body,
        employeeId: cashier.sub,
      });
      await auditLogsService.record({
        ...buildAuditContext(request, cashier),
        action: 'sale.pause',
        entityType: 'held_sale',
        entityId: held.id,
        summary: `Paused sale ${held.holdCode} ($${held.estimatedTotal.toFixed(2)}, ${held.itemCount} items)${held.note ? ` — ${held.note}` : ''}`,
        after: {
          holdCode: held.holdCode,
          customerId: held.customerId,
          estimatedTotal: held.estimatedTotal,
          itemCount: held.itemCount,
          note: held.note,
        },
      });
      set.status = 201;
      return { message: 'Sale paused', data: held };
    },
    {
      body: createHeldSaleSchema,
      detail: {
        summary: 'Pause/hold the current POS cart without deducting stock',
        responses: {
          201: jsonResponse('Sale paused', { message: 'Sale paused', data: {} }),
          400: errorResponses[400],
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  )
  .get(
    '/held/:id',
    async ({ params, currentUser }) => {
      await requireDynamicPermission(currentUser, 'sales', 'view');
      const held = await salesService.getHeldSaleById(params.id);
      return { data: held };
    },
    {
      params: heldSaleIdParamSchema,
      detail: {
        summary: 'Get a paused sale hydrated with live item prices and units for resuming',
        responses: {
          200: jsonResponse('Hydrated paused sale', { data: {} }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  )
  .delete(
    '/held/:id',
    async ({ params, currentUser, request }) => {
      const cashier = await requireDynamicPermission(currentUser, 'sales', 'create');
      const deleted = await salesService.deleteHeldSale(params.id);
      await auditLogsService.record({
        ...buildAuditContext(request, cashier),
        action: 'sale.discard_held',
        entityType: 'held_sale',
        entityId: deleted.id,
        summary: `Discarded paused sale ${deleted.holdCode} ($${deleted.estimatedTotal.toFixed(2)})`,
        before: {
          holdCode: deleted.holdCode,
          estimatedTotal: deleted.estimatedTotal,
          itemCount: deleted.itemCount,
          note: deleted.note,
        },
      });
      return { message: 'Paused sale discarded', data: deleted };
    },
    {
      params: heldSaleIdParamSchema,
      detail: {
        summary: 'Discard a paused sale',
        responses: {
          200: jsonResponse('Paused sale discarded', {
            message: 'Paused sale discarded',
            data: {},
          }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  )
  .get(
    '/:id',
    async ({ params, currentUser }) => {
      await requireDynamicPermission(currentUser, 'sales', 'view');
      const receipt = await salesService.getById(params.id);
      return { data: receipt };
    },
    {
      params: saleIdParamSchema,
      detail: {
        summary: 'Get full receipt details by sale ID',
        responses: {
          200: jsonResponse('Sale receipt', { data: sampleReceipt }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  )
  .post(
    '/:id/refund',
    async ({ params, currentUser, request }) => {
      const actor = await requireDynamicPermission(currentUser, 'sales', 'edit');
      const receipt = await salesService.refund(params.id);
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'sale.refund',
        entityType: 'sale',
        entityId: receipt.id,
        summary: `Refunded sale ${receipt.invoiceNo} ($${receipt.total.toFixed(2)})`,
        before: { status: 'completed', total: receipt.total },
        after: { status: receipt.status, total: receipt.total },
      });
      return { message: 'Sale refunded and stock restored', data: receipt };
    },
    {
      params: saleIdParamSchema,
      detail: {
        summary: 'Refund a completed sale and restore item stock',
        description:
          'Marks the sale as `refunded` and restores tracked item stock inside a database transaction.',
        responses: {
          200: jsonResponse('Sale refunded', {
            message: 'Sale refunded and stock restored',
            data: { ...sampleReceipt, status: 'refunded' },
          }),
          400: errorResponses[400],
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  )
  .post(
    '/:id/repay',
    async ({ params, body, currentUser, request }) => {
      const actor = await requireDynamicPermission(currentUser, 'sales', 'edit');
      const before = await salesService.getById(params.id);
      const receipt = await salesService.repay(params.id, {
        amount: body.amount,
        employeeId: actor.sub,
        paymentMethod: body.paymentMethod,
        note: body.note,
      });
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'sale.repay',
        entityType: 'sale',
        entityId: receipt.id,
        summary: `Recorded debt repayment of $${body.amount.toFixed(2)} for ${receipt.invoiceNo} (remaining: $${receipt.remainingDebt.toFixed(2)})`,
        before: {
          paid: before.paid,
          remainingDebt: before.remainingDebt,
        },
        after: {
          paid: receipt.paid,
          remainingDebt: receipt.remainingDebt,
          paymentMethod: body.paymentMethod ?? receipt.paymentMethod,
          note: body.note ?? null,
        },
      });
      return { message: 'Repayment recorded', data: receipt };
    },
    {
      params: saleIdParamSchema,
      body: repaySaleSchema,
      detail: {
        summary: 'Record a debt repayment against an invoice',
        description:
          'Increases invoice paid amount, reduces remainingDebt, and updates customer debtBalance & debt ledger atomically.',
        responses: {
          200: jsonResponse('Repayment recorded', {
            message: 'Repayment recorded',
            data: sampleReceipt,
          }),
          400: errorResponses[400],
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  );
