import { t } from 'elysia';

export const auditLogIdParamSchema = t.Object({
  id: t.String({ format: 'uuid' }),
});

export const listAuditLogsQuerySchema = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1, default: 1 })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, default: 20 })),
  actorId: t.Optional(t.String({ format: 'uuid' })),
  action: t.Optional(t.String({ maxLength: 80 })),
  entityType: t.Optional(t.String({ maxLength: 60 })),
  entityId: t.Optional(t.String({ maxLength: 80 })),
  search: t.Optional(t.String({ maxLength: 160 })),
  from: t.Optional(t.String()),
  to: t.Optional(t.String()),
});
