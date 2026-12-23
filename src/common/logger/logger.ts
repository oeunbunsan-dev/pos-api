import { createRequire } from 'node:module';
import pino from 'pino';
import { env } from '@/config/env';

function resolvePrettyTarget(): string | undefined {
  if (env.NODE_ENV !== 'development') {
    return undefined;
  }
  try {
    const require = createRequire(import.meta.url);
    return require.resolve('pino-pretty');
  } catch {
    return undefined;
  }
}

const prettyTarget = resolvePrettyTarget();

export const logger = pino({
  level: env.LOG_LEVEL,
  base: {
    service: 'pos-api',
    env: env.NODE_ENV,
  },
  redact: {
    paths: [
      'req.headers.authorization',
      'headers.authorization',
      'password',
      'passwordHash',
      'accessToken',
      'refreshToken',
      '*.password',
      '*.passwordHash',
      '*.accessToken',
      '*.refreshToken',
    ],
    censor: '[REDACTED]',
  },
  ...(prettyTarget
    ? {
        transport: {
          target: prettyTarget,
          options: {
            colorize: true,
            translateTime: 'SYS:yyyy-mm-dd HH:MM:ss.l',
            ignore: 'pid,hostname,service,env',
          },
        },
      }
    : {}),
});

export type Logger = typeof logger;
