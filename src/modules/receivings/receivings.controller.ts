import { Elysia } from 'elysia';
import { authPlugin, requireDynamicPermission } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import { auditLogsService, buildAuditContext } from '@/modules/audit-logs/audit-logs.service';
import {
  createReceivingSchema,
  listReceivingsQuerySchema,
  receivingIdParamSchema,
} from './receivings.schema';
import { receivingsService } from './receivings.service';

const sampleReceiving = {
  id: '550e8400-e29b-41d4-a716-446655440050',
  poNumber: 'PO-2026-0412',
  mode: 'receive',
  supplierId: '550e8400-e29b-41d4-a716-446655440030',
  supplierName: 'ក្រុមហ៊ុន អង្គរ ប៊ីយូធី (Angkor Beauty Supply)',
  employeeId: '550e8400-e29b-41d4-a716-446655440000',
  employeeName: 'System Admin',
  location: 'Phnom Penh',
  paymentType: 'credit',
  notes: 'Monthly restock',
  totalUnits: 10,
  totalCost: 125.0,
  createdAt: '2026-12-04T09:00:00.000Z',
  lines: [
    {
      id: '550e8400-e29b-41d4-a716-446655440051',
      receivingId: '550e8400-e29b-41d4-a716-446655440050',
      itemId: '550e8400-e29b-41d4-a716-446655440010',
      itemName: 'សេរ៉ូមវីតាមីន C (Vitamin C Serum 30ml)',
      upc: '885100000001',
      unitCost: 12.5,
      quantity: 10,
      lineTotal: 125.0,
    },
  ],
};

export const receivingsController = new Elysia({
  prefix: '/receivings',
  tags: ['Receiving'],
})
  .use(authPlugin)
  .post(
    '/',
    async ({ body, currentUser, request, set }) => {
      const actor = await requireDynamicPermission(currentUser, 'receiving', 'create');
      const record = await receivingsService.create({
        ...body,
        employeeId: actor.sub,
      });
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: record.mode === 'return' ? 'receiving.return' : 'receiving.create',
        entityType: 'receiving',
        entityId: record.id,
        summary: `${record.mode === 'return' ? 'Recorded supplier return' : 'Recorded stock receiving'} ${record.poNumber} (${record.totalUnits} units, $${record.totalCost.toFixed(2)})`,
        after: {
          poNumber: record.poNumber,
          mode: record.mode,
          supplierId: record.supplierId,
          paymentType: record.paymentType,
          totalUnits: record.totalUnits,
          totalCost: record.totalCost,
        },
      });
      set.status = 201;
      return {
        message: body.mode === 'return' ? 'Supplier return recorded' : 'Stock receiving recorded',
        data: record,
      };
    },
    {
      body: createReceivingSchema,
      detail: {
        summary: 'Record stock-in receiving or supplier return with atomic updates',
        description:
          'Runs inside a transaction: `receive` increments item stock (initializing `null` to `0 + qty`), updates `costPrice`, and increments `supplier.balance` on `credit`. `return` decrements stock (clamped at `0`) and decrements `supplier.balance` on `credit`.',
        responses: {
          201: jsonResponse('Receiving recorded', {
            message: 'Stock receiving recorded',
            data: sampleReceiving,
          }),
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
      await requireDynamicPermission(currentUser, 'receiving', 'view');
      const { items, meta } = await receivingsService.list(query);
      return { data: items, meta };
    },
    {
      query: listReceivingsQuerySchema,
      detail: {
        summary: 'List stock receivings and supplier returns',
        responses: {
          200: jsonResponse('Paginated receiving list', {
            data: [sampleReceiving],
            meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .get(
    '/:id',
    async ({ params, currentUser }) => {
      await requireDynamicPermission(currentUser, 'receiving', 'view');
      const record = await receivingsService.getById(params.id);
      return { data: record };
    },
    {
      params: receivingIdParamSchema,
      detail: {
        summary: 'Get receiving record details by ID',
        responses: {
          200: jsonResponse('Receiving record', { data: sampleReceiving }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  );
