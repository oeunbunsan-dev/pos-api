import { Elysia, t } from 'elysia';
import { authPlugin, requireRole } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import { auditLogsService, buildAuditContext } from '@/modules/audit-logs/audit-logs.service';
import { databaseService } from './database.service';

export const databaseController = new Elysia({
  prefix: '/database',
  tags: ['Database'],
})
  .use(authPlugin)
  .get(
    '/schema',
    async ({ currentUser }) => {
      requireRole(currentUser, ['admin']);
      const data = await databaseService.getSchema();
      return { data };
    },
    {
      detail: {
        summary: 'Introspect PostgreSQL tables, columns, foreign keys, indexes, and enums (Developer only)',
        responses: {
          200: jsonResponse('Database schema & relationship metadata', {
            data: {
              generatedAt: '2026-12-31T02:00:00.000Z',
              source: 'live',
              databaseName: 'pos_db',
              tableCount: 23,
              relationshipCount: 26,
              columnCount: 210,
              enumCount: 10,
              totalRows: 512,
              tables: [],
              relationships: [],
              enums: [],
            },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .post(
    '/truncate/challenge',
    ({ currentUser }) => {
      const actor = requireRole(currentUser, ['admin']);
      const data = databaseService.createTruncateChallenge(actor.sub);
      return { data };
    },
    {
      detail: {
        summary: 'Generate a one-time random confirmation code to truncate all POS data (Developer only)',
        responses: {
          200: jsonResponse('One-time truncate confirmation challenge', {
            data: {
              challengeId: 'a1b2c3d4',
              confirmationCode: 'TRUNCATE-7F3K9A',
              expiresAt: '2026-12-31T02:35:00.000Z',
              truncatedTables: [],
              preservedTables: [],
            },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .post(
    '/truncate',
    async ({ body, currentUser, request }) => {
      const actor = requireRole(currentUser, ['admin']);
      const result = await databaseService.truncateAllData({
        actorId: actor.sub,
        challengeId: body.challengeId,
        confirmationCode: body.confirmationCode,
      });

      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'database.truncate',
        entityType: 'database',
        entityId: 'all-tables',
        summary: `Truncated ${result.truncatedTables.length} POS tables and removed ${result.deletedEmployeesCount} non-Developer accounts`,
        after: {
          truncatedTables: result.truncatedTables,
          deletedEmployeesCount: result.deletedEmployeesCount,
          preservedAdminsCount: result.preservedAdminsCount,
        },
      });

      return {
        message: 'All POS operational data has been truncated.',
        data: result,
      };
    },
    {
      body: t.Object({
        challengeId: t.String({ minLength: 1 }),
        confirmationCode: t.String({ minLength: 1 }),
      }),
      detail: {
        summary: 'Truncate all POS operational data after verifying the random confirmation code (Developer only)',
        description:
          'Truncates all POS tables (sales, items, customers, suppliers, receivings, categories, units, audit logs, etc.) while preserving Developer accounts, role permissions, and store settings.',
        responses: {
          200: jsonResponse('Database truncated successfully', {
            message: 'All POS operational data has been truncated.',
            data: {
              truncatedAt: '2026-12-31T02:31:00.000Z',
              truncatedTables: [],
              preservedTables: [],
              deletedEmployeesCount: 0,
              preservedAdminsCount: 1,
            },
          }),
          400: errorResponses[400],
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  );
