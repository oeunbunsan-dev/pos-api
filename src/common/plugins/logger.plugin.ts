import { Elysia } from 'elysia';
import { logger } from '@/common/logger/logger';

export interface RequestMeta {
  requestId: string;
  startedAt: number;
  ipAddress: string | null;
}

const requestMetaMap = new WeakMap<Request, RequestMeta>();

export function extractClientIp(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return null;
}

export function getRequestMeta(request: Request): RequestMeta {
  const existing = requestMetaMap.get(request);
  if (existing) return existing;

  const incomingId = request.headers.get('x-request-id')?.trim();
  const meta: RequestMeta = {
    requestId: incomingId && incomingId.length <= 128 ? incomingId : crypto.randomUUID(),
    startedAt: performance.now(),
    ipAddress: extractClientIp(request),
  };
  requestMetaMap.set(request, meta);
  return meta;
}

function getNumericStatus(status: number | string | undefined): number {
  if (typeof status === 'number') return status;
  if (typeof status === 'string') {
    const parsed = Number.parseInt(status, 10);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 200;
}

export const loggerPlugin = new Elysia({ name: 'logger-plugin' })
  .onRequest(({ request, set }) => {
    const meta = getRequestMeta(request);
    set.headers['x-request-id'] = meta.requestId;
  })
  .derive({ as: 'global' }, ({ request }) => {
    const meta = getRequestMeta(request);
    return {
      requestId: meta.requestId,
      clientIp: meta.ipAddress,
    };
  })
  .onAfterResponse({ as: 'global' }, ({ request, set }) => {
    const meta = getRequestMeta(request);
    const durationMs = Math.round((performance.now() - meta.startedAt) * 100) / 100;
    const statusCode = getNumericStatus(set.status);
    const url = new URL(request.url);
    const path = url.pathname;

    const payload = {
      requestId: meta.requestId,
      method: request.method,
      path,
      statusCode,
      durationMs,
      ip: meta.ipAddress,
      userAgent: request.headers.get('user-agent') ?? undefined,
    };

    if (statusCode >= 500) {
      logger.error(payload, 'HTTP request failed');
    } else if (statusCode >= 400) {
      logger.warn(payload, 'HTTP request client error');
    } else if (path === '/health' || path.startsWith('/docs')) {
      logger.debug(payload, 'HTTP request completed');
    } else {
      logger.info(payload, 'HTTP request completed');
    }
  });
