import { Elysia } from 'elysia';
import { authPlugin, requireDynamicPermission } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import { auditLogIdParamSchema, listAuditLogsQuerySchema } from './audit-logs.schema';
import { auditLogsService } from './audit-logs.service';

const sampleAuditLog = {
  id: '550e8400-e29b-41d4-a716-446655440090',
  actorId: '550e8400-e29b-41d4-a716-446655440000',
  actorName: 'System Admin',
  action: 'sale.refund',
  entityType: 'sale',
  entityId: '550e8400-e29b-41d4-a716-446655440040',
  summary: 'Refunded sale INV-2026-0007 ($44.00)',
  before: { status: 'completed', total: 44.0 },
  after: { status: 'refunded', total: 44.0 },
  ipAddress: '127.0.0.1',
  requestId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  createdAt: '2026-12-07T08:00:00.000Z',
};

export const auditLogsController = new Elysia({
  prefix: '/audit-logs',
  tags: ['Audit Logs'],
})
  .use(authPlugin)
  .get(
    '/',
    async ({ query, currentUser }) => {
      await requireDynamicPermission(currentUser, 'audit_logs', 'view');
      const { items, meta } = await auditLogsService.list(query);
      return { data: items, meta };
    },
    {
      query: listAuditLogsQuerySchema,
      detail: {
        summary: 'List POS audit logs with filters and pagination',
        description:
          'Admin-only endpoint returning immutable audit trail entries for sensitive POS actions (sales, refunds, item price/stock changes, receiving, employee/permission changes, settings, and logins).',
        responses: {
          200: jsonResponse('Paginated audit logs', {
            data: [sampleAuditLog],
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
      await requireDynamicPermission(currentUser, 'audit_logs', 'view');
      const entry = await auditLogsService.getById(params.id);
      return { data: entry };
    },
    {
      params: auditLogIdParamSchema,
      detail: {
        summary: 'Get a single audit log entry by ID',
        description: 'Admin-only endpoint.',
        responses: {
          200: jsonResponse('Audit log entry', { data: sampleAuditLog }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  );
