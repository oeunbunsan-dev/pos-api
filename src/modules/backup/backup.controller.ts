import { Elysia } from 'elysia';
import { authPlugin, requireRole } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import { auditLogsService, buildAuditContext } from '@/modules/audit-logs/audit-logs.service';
import { restoreBackupBodySchema } from './backup.schema';
import { backupService } from './backup.service';

export const backupController = new Elysia({
  prefix: '/backup',
  tags: ['Backup'],
})
  .use(authPlugin)
  .get(
    '/summary',
    async ({ currentUser }) => {
      requireRole(currentUser, ['admin']);
      const data = await backupService.getSummary();
      return { data };
    },
    {
      detail: {
        summary: 'Get database table counts and backup overview (Developer only)',
        responses: {
          200: jsonResponse('Database backup summary', {
            data: {
              generatedAt: '2026-12-27T05:00:00.000Z',
              tableCount: 17,
              totalRecords: 245,
              counts: {},
            },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .get(
    '/export',
    async ({ currentUser, request }) => {
      const actor = requireRole(currentUser, ['admin']);
      const snapshot = await backupService.exportBackup({
        id: actor.sub,
        username: actor.username,
      });

      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'backup.export',
        entityType: 'backup',
        entityId: 'full-snapshot',
        summary: `Exported full POS JSON backup (${snapshot.totalRecords} records)`,
        after: { totalRecords: snapshot.totalRecords, counts: snapshot.counts },
      });

      return { data: snapshot };
    },
    {
      detail: {
        summary: 'Export full POS database snapshot as JSON (Developer only)',
        responses: {
          200: jsonResponse('Full JSON backup snapshot', {
            data: {
              app: 'ekran-pos',
              version: 1,
              exportedAt: '2026-12-27T05:00:00.000Z',
              totalRecords: 245,
              counts: {},
              tables: {},
            },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .post(
    '/restore',
    async ({ body, currentUser, request }) => {
      const actor = requireRole(currentUser, ['admin']);
      const result = await backupService.restoreBackup(body);

      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'backup.restore',
        entityType: 'backup',
        entityId: 'full-snapshot',
        summary: `Restored POS database from JSON backup (${result.totalRecords} records)`,
        after: { totalRecords: result.totalRecords, counts: result.counts },
      });

      return {
        message: 'Database restored successfully from backup.',
        data: result,
      };
    },
    {
      body: restoreBackupBodySchema,
      detail: {
        summary: 'Restore POS database from a JSON backup snapshot (Developer only)',
        description:
          'Atomically replaces all POS tables from an exported JSON snapshot and resets ID sequences.',
        responses: {
          200: jsonResponse('Database restored', {
            message: 'Database restored successfully from backup.',
            data: {
              restoredAt: '2026-12-27T05:00:00.000Z',
              totalRecords: 245,
              counts: {},
            },
          }),
          400: errorResponses[400],
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  );
