import { and, asc, count, eq, gte, inArray } from 'drizzle-orm';
import { logger } from '@/common/logger/logger';
import {
  getTelegramConfig,
  telegramService,
  type TodaySalesSummary,
} from '@/common/services/telegram.service';
import { db } from '@/db';
import { items, saleLines, sales, storeSettings } from '@/db/schema';
import { dashboardService } from '@/modules/dashboard/dashboard.service';

const SCHEDULER_INTERVAL_MS = 30_000;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function getZonedDateTimeParts(date: Date, timeZone: string): {
  dateKey: string;
  timeKey: string;
  hour: number;
} {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);

    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
    const hour = Number.parseInt(get('hour'), 10) % 24;
    const hh = String(hour).padStart(2, '0');
    const mm = get('minute');
    return {
      dateKey: `${get('year')}-${get('month')}-${get('day')}`,
      timeKey: `${hh}:${mm}`,
      hour,
    };
  } catch {
    const pad = (n: number) => String(n).padStart(2, '0');
    return {
      dateKey: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
      timeKey: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
      hour: date.getHours(),
    };
  }
}

/**
 * Computes the UTC Date representing 00:00:00 of "today" in the given IANA timezone.
 */
function getStartOfTodayInTimezone(timeZone: string, now = new Date()): {
  startUtc: Date;
  dateLabel: string;
} {
  const { dateKey } = getZonedDateTimeParts(now, timeZone);

  // Estimate timezone offset at `now` by comparing local wall-clock formatted in UTC vs target TZ
  const utcParts = getZonedDateTimeParts(now, 'UTC');
  const tzDate = new Date(`${dateKey}T${getZonedDateTimeParts(now, timeZone).timeKey}:00Z`);
  const utcDate = new Date(`${utcParts.dateKey}T${utcParts.timeKey}:00Z`);
  const offsetMs = tzDate.getTime() - utcDate.getTime();

  const midnightAsUtc = new Date(`${dateKey}T00:00:00Z`);
  const startUtc = new Date(midnightAsUtc.getTime() - offsetMs);

  return { startUtc, dateLabel: dateKey };
}

async function getStoreName(): Promise<string | undefined> {
  const [settings] = await db
    .select({ storeName: storeSettings.storeName })
    .from(storeSettings)
    .where(eq(storeSettings.id, 'default'))
    .limit(1);
  return settings?.storeName;
}

async function getTodaySalesSummary(timeZone: string): Promise<TodaySalesSummary> {
  const { startUtc, dateLabel } = getStartOfTodayInTimezone(timeZone);

  const todaySales = await db
    .select({
      id: sales.id,
      total: sales.total,
      totalKhr: sales.totalKhr,
      paymentMethod: sales.paymentMethod,
    })
    .from(sales)
    .where(and(eq(sales.status, 'completed'), gte(sales.createdAt, startUtc)));

  if (todaySales.length === 0) {
    return {
      dateLabel,
      ordersCount: 0,
      totalRevenueUsd: 0,
      totalRevenueKhr: 0,
      totalProfitUsd: 0,
      itemsSoldCount: 0,
      byPaymentMethod: { cash: 0, khqr: 0, card: 0 },
    };
  }

  let totalRevenueUsd = 0;
  let totalRevenueKhr = 0;
  const byPaymentMethod = { cash: 0, khqr: 0, card: 0 };

  for (const s of todaySales) {
    const usd = Number(s.total);
    totalRevenueUsd = round2(totalRevenueUsd + usd);
    totalRevenueKhr += s.totalKhr;
    if (s.paymentMethod === 'cash') {
      byPaymentMethod.cash = round2(byPaymentMethod.cash + usd);
    } else if (s.paymentMethod === 'khqr') {
      byPaymentMethod.khqr = round2(byPaymentMethod.khqr + usd);
    } else if (s.paymentMethod === 'card') {
      byPaymentMethod.card = round2(byPaymentMethod.card + usd);
    }
  }

  const saleIds = todaySales.map((s) => s.id);
  const lines = await db
    .select({
      quantity: saleLines.quantity,
      lineProfit: saleLines.lineProfit,
    })
    .from(saleLines)
    .where(inArray(saleLines.saleId, saleIds));

  let totalProfitUsd = 0;
  let itemsSoldCount = 0;
  for (const line of lines) {
    totalProfitUsd = round2(totalProfitUsd + Number(line.lineProfit));
    itemsSoldCount += line.quantity;
  }

  return {
    dateLabel,
    ordersCount: todaySales.length,
    totalRevenueUsd,
    totalRevenueKhr,
    totalProfitUsd,
    itemsSoldCount,
    byPaymentMethod,
  };
}

async function getOutOfStockOnly(limit = 30) {
  const [[{ outOfStockCount }], rows] = await Promise.all([
    db.select({ outOfStockCount: count() }).from(items).where(eq(items.quantity, 0)),
    db
      .select({
        name: items.name,
        upc: items.upc,
        categoryFullPath: items.categoryFullPath,
        quantity: items.quantity,
        lowStockThreshold: items.lowStockThreshold,
      })
      .from(items)
      .where(eq(items.quantity, 0))
      .orderBy(asc(items.name))
      .limit(limit),
  ]);

  return {
    outOfStockCount,
    items: rows.map((r) => ({
      name: r.name,
      upc: r.upc ?? null,
      categoryFullPath: r.categoryFullPath,
      quantity: r.quantity ?? 0,
      lowStockThreshold: r.lowStockThreshold,
      status: 'out_of_stock' as const,
    })),
  };
}

async function handleBotCommand(rawText: string, chatId: string): Promise<void> {
  const cmd = rawText.trim().split(/\s+/)[0]?.split('@')[0]?.toLowerCase();
  const { timezone } = getTelegramConfig();

  if (cmd === '/stock') {
    const [storeName, alerts] = await Promise.all([
      getStoreName(),
      dashboardService.getStockAlerts(30),
    ]);
    await telegramService.sendStockSummary(
      {
        storeName,
        outOfStockCount: alerts.outOfStockCount,
        lowStockCount: alerts.lowStockCount,
        items: alerts.items,
      },
      chatId,
    );
    return;
  }

  if (cmd === '/out') {
    const [storeName, outOfStock] = await Promise.all([getStoreName(), getOutOfStockOnly(30)]);
    await telegramService.sendOutOfStockSummary(
      {
        storeName,
        outOfStockCount: outOfStock.outOfStockCount,
        items: outOfStock.items,
      },
      chatId,
    );
    return;
  }

  if (cmd === '/today') {
    const [storeName, todaySales] = await Promise.all([
      getStoreName(),
      getTodaySalesSummary(timezone),
    ]);
    await telegramService.sendTodaySalesSummary({ storeName, sales: todaySales }, chatId);
    return;
  }

  if (cmd === '/digest') {
    const [storeName, todaySales, alerts] = await Promise.all([
      getStoreName(),
      getTodaySalesSummary(timezone),
      dashboardService.getStockAlerts(30),
    ]);
    await telegramService.sendEndOfDayDigest(
      {
        storeName,
        sales: todaySales,
        stock: alerts,
      },
      chatId,
    );
    return;
  }

  if (cmd === '/help' || cmd === '/start') {
    await telegramService.sendHelpMessage(chatId);
  }
}

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let pollingAbortController: AbortController | null = null;
let isRunning = false;
const sentScheduleKeys = new Set<string>();

async function runScheduledSlot(hour: number): Promise<void> {
  const { timezone } = getTelegramConfig();
  const [storeName, alerts] = await Promise.all([
    getStoreName(),
    dashboardService.getStockAlerts(30),
  ]);

  if (hour >= 15) {
    const todaySales = await getTodaySalesSummary(timezone);
    await telegramService.sendEndOfDayDigest({
      storeName,
      sales: todaySales,
      stock: alerts,
    });
    logger.info('Sent scheduled Telegram end-of-day digest');
  } else {
    // Morning / daytime check: skip if all stock is healthy to avoid noise
    if (alerts.outOfStockCount === 0 && alerts.lowStockCount === 0) {
      logger.debug('Skipped morning Telegram stock summary: all stock levels healthy');
      return;
    }
    await telegramService.sendStockSummary({
      storeName,
      title: 'Daily Stock Check',
      outOfStockCount: alerts.outOfStockCount,
      lowStockCount: alerts.lowStockCount,
      items: alerts.items,
    });
    logger.info('Sent scheduled Telegram daily stock check');
  }
}

function startDailyScheduler(): void {
  const checkSchedule = () => {
    const config = getTelegramConfig();
    if (!config.botToken || !config.chatId || config.dailyTimes.length === 0) {
      return;
    }

    const { dateKey, timeKey, hour } = getZonedDateTimeParts(new Date(), config.timezone);

    // Prune old day keys to keep memory flat
    for (const key of sentScheduleKeys) {
      if (!key.startsWith(`${dateKey}@`)) {
        sentScheduleKeys.delete(key);
      }
    }

    if (!config.dailyTimes.includes(timeKey)) {
      return;
    }

    const slotKey = `${dateKey}@${timeKey}`;
    if (sentScheduleKeys.has(slotKey)) {
      return;
    }
    sentScheduleKeys.add(slotKey);

    void runScheduledSlot(hour).catch((err) => {
      logger.warn({ err, slotKey }, 'Scheduled Telegram alert failed');
    });
  };

  schedulerTimer = setInterval(checkSchedule, SCHEDULER_INTERVAL_MS);
  checkSchedule();
}

async function runBotPollingLoop(signal: AbortSignal): Promise<void> {
  // Register clickable slash commands in Telegram UI
  await telegramService.setMyCommands([
    { command: 'stock', description: 'Out of stock & low stock summary' },
    { command: 'out', description: 'Out of stock items only' },
    { command: 'today', description: "Today's sales & profit summary" },
    { command: 'digest', description: 'Combined sales + stock closing digest' },
    { command: 'help', description: 'List available POS bot commands' },
  ]);

  // Drain any stale backlog on startup so old messages aren't re-answered
  let offset: number | undefined;
  const initial = await telegramService.getUpdates({ timeoutSeconds: 0, signal });
  if (initial.ok && initial.updates.length > 0) {
    offset = initial.updates[initial.updates.length - 1]!.update_id + 1;
  }

  while (!signal.aborted) {
    const res = await telegramService.getUpdates({
      offset,
      timeoutSeconds: 25,
      signal,
    });

    if (signal.aborted) break;

    if (!res.ok) {
      const delayMs = res.status === 409 ? 15_000 : 5_000;
      if (res.status === 409) {
        logger.warn(
          'Telegram polling conflict (409): another bot instance may be running. Retrying in 15s.',
        );
      }
      await new Promise((r) => setTimeout(r, delayMs));
      continue;
    }

    const allowedChatId = getTelegramConfig().chatId;
    for (const update of res.updates) {
      offset = update.update_id + 1;
      const msg = update.message;
      if (!msg?.text) continue;

      const incomingChatId = String(msg.chat.id);
      // Only respond to the configured shop owner / group chat
      if (incomingChatId !== allowedChatId) {
        logger.debug({ incomingChatId }, 'Ignored Telegram command from unauthorized chat');
        continue;
      }

      if (msg.text.trim().startsWith('/')) {
        try {
          await handleBotCommand(msg.text, incomingChatId);
        } catch (err) {
          logger.warn({ err, command: msg.text }, 'Failed to handle Telegram bot command');
        }
      }
    }
  }
}

export function startTelegramAutomation(): void {
  if (isRunning) return;
  const config = getTelegramConfig();
  if (!config.botToken || !config.chatId) {
    logger.debug('Telegram automation not started: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set');
    return;
  }

  isRunning = true;

  if (config.dailyTimes.length > 0) {
    startDailyScheduler();
    logger.info(
      { times: config.dailyTimes, timezone: config.timezone },
      'Telegram daily stock alert scheduler started',
    );
  }

  if (config.botCommandsEnabled) {
    pollingAbortController = new AbortController();
    void runBotPollingLoop(pollingAbortController.signal).catch((err) => {
      if (!pollingAbortController?.signal.aborted) {
        logger.warn({ err }, 'Telegram bot polling loop exited unexpectedly');
      }
    });
    logger.info('Telegram bot command listener started (/stock, /out, /today, /digest, /help)');
  }
}

export function stopTelegramAutomation(): void {
  if (!isRunning) return;
  isRunning = false;

  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }

  if (pollingAbortController) {
    pollingAbortController.abort();
    pollingAbortController = null;
  }
}
