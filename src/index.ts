import { createApp } from '@/app';
import { logger } from '@/common/logger/logger';
import {
  startTelegramAutomation,
  stopTelegramAutomation,
} from '@/common/services/telegram-automation.service';
import { env } from '@/config/env';
import { closeDatabaseConnection } from '@/db';

const app = createApp().listen({
  port: env.PORT,
  hostname: env.HOST,
});

startTelegramAutomation();

logger.info(
  {
    host: app.server?.hostname,
    port: app.server?.port,
    docs: '/docs',
  },
  `POS API running at http://${app.server?.hostname}:${app.server?.port} (docs: /docs)`,
);

async function shutdown(signal: string) {
  logger.info({ signal }, `Received ${signal}, shutting down gracefully...`);
  stopTelegramAutomation();
  await app.stop();
  await closeDatabaseConnection();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
