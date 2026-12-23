const nodeEnv = process.env.NODE_ENV ?? 'development';

const defaultLogLevel =
  nodeEnv === 'test' ? 'silent' : nodeEnv === 'production' ? 'info' : 'debug';

const jwtSecret = process.env.JWT_SECRET ?? 'dev-only-secret-change-in-production';
const jwtRefreshSecret =
  process.env.JWT_REFRESH_SECRET ?? `${jwtSecret}-refresh-secret`;

if (nodeEnv === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  throw new Error('JWT_SECRET must be set to at least 32 characters in production');
}

export const env = {
  NODE_ENV: nodeEnv as 'development' | 'production' | 'test',
  LOG_LEVEL: (process.env.LOG_LEVEL ?? defaultLogLevel) as
    | 'fatal'
    | 'error'
    | 'warn'
    | 'info'
    | 'debug'
    | 'trace'
    | 'silent',
  PORT: Number(process.env.PORT ?? 3000),
  HOST: process.env.HOST ?? '0.0.0.0',
  DATABASE_URL:
    process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/pos_db',
  JWT_SECRET: jwtSecret,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN ?? '7d',
  JWT_REFRESH_SECRET: jwtRefreshSecret,
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN ?? '30d',
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? 'http://localhost:3000',
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN?.trim() || '',
  TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID?.trim() || '',
  TELEGRAM_ALERT_TIMEZONE: process.env.TELEGRAM_ALERT_TIMEZONE?.trim() || 'Asia/Phnom_Penh',
  TELEGRAM_DAILY_TIMES: process.env.TELEGRAM_DAILY_TIMES?.trim() ?? '08:00,18:00',
  TELEGRAM_BOT_COMMANDS_ENABLED:
    (process.env.TELEGRAM_BOT_COMMANDS_ENABLED?.trim().toLowerCase() ?? 'true') !== 'false',
} as const;
