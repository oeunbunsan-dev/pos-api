import { Elysia } from 'elysia';
import { jsonResponse } from '@/common/utils/openapi';
import { checkDatabaseConnection } from '@/db';

export const healthController = new Elysia({
  prefix: '/health',
  tags: ['Health'],
}).get(
  '/',
  async ({ set }) => {
    const dbHealthy = await checkDatabaseConnection();
    if (!dbHealthy) {
      set.status = 503;
    }

    return {
      status: dbHealthy ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      services: {
        database: dbHealthy ? 'up' : 'down',
      },
    };
  },
  {
    detail: {
      summary: 'Health check',
      description: 'Checks API liveness and PostgreSQL connectivity',
      security: [],
      responses: {
        200: jsonResponse('Service healthy', {
          status: 'ok',
          timestamp: '2026-12-04T09:00:00.000Z',
          uptimeSeconds: 120,
          services: { database: 'up' },
        }),
        503: jsonResponse('Database degraded', {
          status: 'degraded',
          timestamp: '2026-12-04T09:00:00.000Z',
          uptimeSeconds: 120,
          services: { database: 'down' },
        }),
      },
    },
  },
);
