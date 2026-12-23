import { and, count, desc, eq, gte, ilike, lte, or } from 'drizzle-orm';
import { NotFoundError } from '@/common/errors/app-error';
import { logger } from '@/common/logger/logger';
import type { AuthUser } from '@/common/plugins/auth.plugin';
import { getRequestMeta } from '@/common/plugins/logger.plugin';
import { parsePagination } from '@/common/utils/response';
import { db } from '@/db';
import { type AuditLog, auditLogs } from '@/db/schema';

export type DbOrTx = Pick<typeof db, 'insert'>;

export interface AuditContext {
  actorId?: string | null;
  actorName?: string | null;
  ipAddress?: string | null;
  requestId?: string | null;
}

export function buildAuditContext(
  request: Request,
  actor?: Pick<AuthUser, 'sub' | 'name'> | null,
): AuditContext {
  const meta = getRequestMeta(request);
  return {
    actorId: actor?.sub ?? null,
    actorName: actor?.name ?? null,
    ipAddress: meta.ipAddress,
    requestId: meta.requestId,
  };
}

export interface RecordAuditInput extends AuditContext {
  action: string;
  entityType: string;
  entityId?: string | null;
  summary?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

function formatAuditLog(row: AuditLog) {
  return {
    id: row.id,
    actorId: row.actorId,
    actorName: row.actorName,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    summary: row.summary,
    before: row.before ?? null,
    after: row.after ?? null,
    ipAddress: row.ipAddress,
    requestId: row.requestId,
    createdAt: row.createdAt,
  };
}

export const auditLogsService = {
  async record(input: RecordAuditInput, tx?: DbOrTx): Promise<void> {
    const values = {
      actorId: input.actorId ?? null,
      actorName: input.actorName ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      summary: input.summary ?? null,
      before: input.before ?? null,
      after: input.after ?? null,
      ipAddress: input.ipAddress ?? null,
      requestId: input.requestId ?? null,
    };

    if (tx) {
      await tx.insert(auditLogs).values(values);
      return;
    }

    try {
      await db.insert(auditLogs).values(values);
    } catch (err) {
      logger.error(
        {
          err,
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId,
          requestId: input.requestId,
        },
        'Failed to write audit log entry',
      );
    }
  },

  async list(filters: {
    page?: number;
    limit?: number;
    actorId?: string;
    action?: string;
    entityType?: string;
    entityId?: string;
    search?: string;
    from?: string;
    to?: string;
  }) {
    const { page, limit, offset } = parsePagination(filters.page ?? 1, filters.limit ?? 20);

    const conditions = [];
    if (filters.actorId) {
      conditions.push(eq(auditLogs.actorId, filters.actorId));
    }
    if (filters.action) {
      conditions.push(eq(auditLogs.action, filters.action));
    }
    if (filters.entityType) {
      conditions.push(eq(auditLogs.entityType, filters.entityType));
    }
    if (filters.entityId) {
      conditions.push(eq(auditLogs.entityId, filters.entityId));
    }
    if (filters.from) {
      const fromDate = new Date(filters.from);
      if (!Number.isNaN(fromDate.getTime())) {
        conditions.push(gte(auditLogs.createdAt, fromDate));
      }
    }
    if (filters.to) {
      const toDate = new Date(filters.to);
      if (!Number.isNaN(toDate.getTime())) {
        conditions.push(lte(auditLogs.createdAt, toDate));
      }
    }

    const term = filters.search?.trim();
    if (term) {
      conditions.push(
        or(
          ilike(auditLogs.summary, `%${term}%`),
          ilike(auditLogs.action, `%${term}%`),
          ilike(auditLogs.actorName, `%${term}%`),
          ilike(auditLogs.entityId, `%${term}%`),
        ),
      );
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, [{ total }]] = await Promise.all([
      db
        .select()
        .from(auditLogs)
        .where(where)
        .orderBy(desc(auditLogs.createdAt))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() }).from(auditLogs).where(where),
    ]);

    return {
      items: rows.map(formatAuditLog),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async getById(id: string) {
    const [row] = await db.select().from(auditLogs).where(eq(auditLogs.id, id)).limit(1);
    if (!row) {
      throw new NotFoundError('Audit log entry not found');
    }
    return formatAuditLog(row);
  },
};
