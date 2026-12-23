import { Elysia } from 'elysia';
import { logger } from '@/common/logger/logger';
import { getRequestMeta } from '@/common/plugins/logger.plugin';
import { env } from '@/config/env';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, statusCode = 500, code = 'INTERNAL_ERROR', details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', details?: unknown) {
    super(message, 400, 'BAD_REQUEST', details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized') {
    super(message, 401, 'UNAUTHORIZED');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden: insufficient permissions') {
    super(message, 403, 'FORBIDDEN');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND');
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource already exists') {
    super(message, 409, 'CONFLICT');
  }
}

function getPostgresErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const record = err as Record<string, unknown>;
  if (typeof record.code === 'string') return record.code;
  if (record.cause && typeof record.cause === 'object') {
    const cause = record.cause as Record<string, unknown>;
    if (typeof cause.code === 'string') return cause.code;
  }
  return undefined;
}

function formatErrorResponse(
  statusCode: number,
  code: string,
  message: string,
  details?: unknown,
) {
  return {
    success: false as const,
    message,
    statusCode,
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  };
}

export const errorHandler = new Elysia({ name: 'error-handler' }).onError(
  { as: 'global' },
  ({ code, error, request, set }) => {
    const meta = getRequestMeta(request);
    const path = new URL(request.url).pathname;
    const errorContext = {
      requestId: meta.requestId,
      method: request.method,
      path,
    };

    if (error instanceof AppError) {
      if (error.statusCode >= 500) {
        logger.error({ ...errorContext, err: error, code: error.code }, error.message);
      }
      set.status = error.statusCode;
      return formatErrorResponse(error.statusCode, error.code, error.message, error.details);
    }

    if (code === 'VALIDATION') {
      set.status = 422;
      return formatErrorResponse(422, 'VALIDATION_ERROR', 'Request validation failed', error.all);
    }

    if (code === 'NOT_FOUND') {
      set.status = 404;
      return formatErrorResponse(404, 'ROUTE_NOT_FOUND', 'Endpoint not found');
    }

    const pgCode = getPostgresErrorCode(error);
    if (pgCode === '23505') {
      set.status = 409;
      return formatErrorResponse(
        409,
        'CONFLICT',
        'A record with this unique value already exists',
      );
    }

    if (pgCode === '23503') {
      set.status = 400;
      return formatErrorResponse(
        400,
        'FOREIGN_KEY_VIOLATION',
        'Referenced record does not exist or cannot be removed while in use',
      );
    }

    if (pgCode === '22P02') {
      set.status = 400;
      return formatErrorResponse(
        400,
        'INVALID_INPUT',
        'Invalid input syntax (e.g. malformed UUID or number)',
      );
    }

    if (pgCode === '42P01') {
      logger.error({ ...errorContext, pgCode, err: error }, 'Database tables are not initialized');
      set.status = 500;
      return formatErrorResponse(
        500,
        'DATABASE_NOT_INITIALIZED',
        'Database tables are not initialized. Run `bun run db:push` first.',
      );
    }

    if (pgCode === 'ECONNREFUSED' || pgCode === 'ENOTFOUND' || pgCode === 'CONNECT_TIMEOUT') {
      logger.error({ ...errorContext, pgCode, err: error }, 'Database connection unavailable');
      set.status = 503;
      return formatErrorResponse(
        503,
        'DATABASE_UNAVAILABLE',
        'Unable to connect to PostgreSQL. Check that the database is running and DATABASE_URL is correct.',
      );
    }

    logger.error({ ...errorContext, err: error }, 'Unhandled server error');
    set.status = 500;
    const message =
      env.NODE_ENV !== 'production' && error instanceof Error
        ? error.message
        : 'An unexpected error occurred';
    return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', message);
  },
);
