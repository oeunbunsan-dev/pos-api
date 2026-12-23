import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { logger } from '@/common/logger/logger';
import { env } from '@/config/env';

function readDotEnvKey(key: string): string | undefined {
  try {
    const envPath = resolve(process.cwd(), '.env');
    if (!existsSync(envPath)) return undefined;
    const content = readFileSync(envPath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;
      const k = line.slice(0, eqIdx).trim();
      if (k !== key) continue;
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      return val.trim();
    }
  } catch {
    // Ignore file read errors
  }
  return undefined;
}

export interface TelegramConfig {
  botToken: string;
  chatId: string;
  timezone: string;
  dailyTimes: string[];
  botCommandsEnabled: boolean;
}

export function getTelegramConfig(): TelegramConfig {
  const botToken =
    process.env.TELEGRAM_BOT_TOKEN?.trim() ||
    env.TELEGRAM_BOT_TOKEN ||
    readDotEnvKey('TELEGRAM_BOT_TOKEN') ||
    '';
  const chatId =
    process.env.TELEGRAM_CHAT_ID?.trim() ||
    env.TELEGRAM_CHAT_ID ||
    readDotEnvKey('TELEGRAM_CHAT_ID') ||
    '';
  const timezone =
    process.env.TELEGRAM_ALERT_TIMEZONE?.trim() ||
    readDotEnvKey('TELEGRAM_ALERT_TIMEZONE') ||
    env.TELEGRAM_ALERT_TIMEZONE ||
    'Asia/Phnom_Penh';

  const rawTimes =
    process.env.TELEGRAM_DAILY_TIMES !== undefined
      ? process.env.TELEGRAM_DAILY_TIMES.trim()
      : (readDotEnvKey('TELEGRAM_DAILY_TIMES') ?? env.TELEGRAM_DAILY_TIMES);

  const dailyTimes = rawTimes
    .split(',')
    .map((t) => t.trim())
    .filter((t) => /^\d{2}:\d{2}$/.test(t));

  const rawCmdEnabled =
    process.env.TELEGRAM_BOT_COMMANDS_ENABLED ??
    readDotEnvKey('TELEGRAM_BOT_COMMANDS_ENABLED');
  const botCommandsEnabled =
    rawCmdEnabled !== undefined
      ? rawCmdEnabled.trim().toLowerCase() !== 'false'
      : env.TELEGRAM_BOT_COMMANDS_ENABLED;

  return { botToken, chatId, timezone, dailyTimes, botCommandsEnabled };
}

export interface StockTransitionAlert {
  name: string;
  upc: string | null;
  categoryFullPath: string;
  previousQuantity: number;
  newQuantity: number;
  lowStockThreshold: number;
  baseUnit: string;
  status: 'out_of_stock' | 'low_stock';
}

export interface StockSummaryItem {
  name: string;
  upc: string | null;
  categoryFullPath: string;
  quantity: number;
  lowStockThreshold: number;
  status: 'out_of_stock' | 'low_stock';
}

export interface TodaySalesSummary {
  dateLabel: string;
  ordersCount: number;
  totalRevenueUsd: number;
  totalRevenueKhr: number;
  totalProfitUsd: number;
  itemsSoldCount: number;
  byPaymentMethod: {
    cash: number;
    khqr: number;
    card: number;
  };
}

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number | string; type?: string };
    text?: string;
  };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function formatMoney(amount: number): string {
  return `$${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatKhr(amount: number): string {
  return `${Math.round(amount).toLocaleString('en-US')} ៛`;
}

function formatTimestamp(date = new Date(), timeZone = getTelegramConfig().timezone): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
    return `${get('day')}-${get('month')}-${get('year')} ${get('hour')}:${get('minute')}`;
  } catch {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
}

export function getStockAlertTransition(params: {
  previousQuantity: number | null;
  newQuantity: number | null;
  lowStockThreshold: number;
}): 'out_of_stock' | 'low_stock' | null {
  const { previousQuantity, newQuantity, lowStockThreshold } = params;
  if (newQuantity === null) return null;

  // Crossed into out of stock (0)
  if (newQuantity <= 0 && (previousQuantity === null || previousQuantity > 0)) {
    return 'out_of_stock';
  }

  // Crossed into low stock (1..threshold) from above threshold or untracked
  if (
    newQuantity > 0 &&
    newQuantity <= lowStockThreshold &&
    (previousQuantity === null || previousQuantity > lowStockThreshold)
  ) {
    return 'low_stock';
  }

  return null;
}

export const telegramService = {
  isConfigured(): boolean {
    const { botToken, chatId } = getTelegramConfig();
    return Boolean(botToken && chatId);
  },

  async sendMessage(
    htmlText: string,
    targetChatId?: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const { botToken, chatId } = getTelegramConfig();
    const resolvedChatId = targetChatId ?? chatId;
    if (!botToken || !resolvedChatId) {
      logger.debug('Telegram alert skipped: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set');
      return { ok: false, error: 'Telegram is not configured' };
    }

    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          chat_id: resolvedChatId,
          text: htmlText,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
      });

      const payload = (await response.json().catch(() => null)) as
        | { ok?: boolean; description?: string }
        | null;

      if (!response.ok || !payload?.ok) {
        const errorMsg = payload?.description ?? `HTTP ${response.status}`;
        logger.warn({ status: response.status, error: errorMsg }, 'Telegram sendMessage failed');
        return { ok: false, error: errorMsg };
      }

      return { ok: true };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      logger.warn({ err: error }, 'Telegram sendMessage request error');
      return { ok: false, error: errorMsg };
    }
  },

  async setMyCommands(
    commands: Array<{ command: string; description: string }>,
  ): Promise<boolean> {
    const { botToken } = getTelegramConfig();
    if (!botToken) return false;

    try {
      const res = await fetch(`https://api.telegram.org/bot${botToken}/setMyCommands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ commands }),
      });
      const payload = (await res.json().catch(() => null)) as { ok?: boolean } | null;
      return Boolean(res.ok && payload?.ok);
    } catch (error) {
      logger.warn({ err: error }, 'Telegram setMyCommands failed');
      return false;
    }
  },

  async getUpdates(params: {
    offset?: number;
    timeoutSeconds?: number;
    signal?: AbortSignal;
  }): Promise<{ ok: boolean; status?: number; updates: TelegramUpdate[]; error?: string }> {
    const { botToken } = getTelegramConfig();
    if (!botToken) return { ok: false, updates: [], error: 'Bot token not configured' };

    const timeoutSeconds = params.timeoutSeconds ?? 25;
    const url = new URL(`https://api.telegram.org/bot${botToken}/getUpdates`);
    url.searchParams.set('timeout', String(timeoutSeconds));
    url.searchParams.set('allowed_updates', JSON.stringify(['message']));
    if (params.offset !== undefined) {
      url.searchParams.set('offset', String(params.offset));
    }

    try {
      const res = await fetch(url.toString(), {
        signal: params.signal ?? AbortSignal.timeout((timeoutSeconds + 10) * 1000),
      });
      const payload = (await res.json().catch(() => null)) as
        | { ok?: boolean; result?: TelegramUpdate[]; description?: string }
        | null;

      if (!res.ok || !payload?.ok) {
        return {
          ok: false,
          status: res.status,
          updates: [],
          error: payload?.description ?? `HTTP ${res.status}`,
        };
      }

      return {
        ok: true,
        status: res.status,
        updates: payload.result ?? [],
      };
    } catch (error) {
      return {
        ok: false,
        updates: [],
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  },

  async notifyStockTransitions(
    alerts: StockTransitionAlert[],
    context?: { invoiceNo?: string; source?: 'sale' | 'item_update' },
  ): Promise<void> {
    if (alerts.length === 0 || !this.isConfigured()) return;

    const outOfStock = alerts.filter((a) => a.status === 'out_of_stock');
    const lowStock = alerts.filter((a) => a.status === 'low_stock');

    const lines: string[] = [];
    lines.push('⚠️ <b>Stock Alert</b>');

    if (context?.invoiceNo) {
      lines.push(`🧾 Invoice: <code>${escapeHtml(context.invoiceNo)}</code>`);
    }
    lines.push(`🕒 ${formatTimestamp()}`);

    if (outOfStock.length > 0) {
      lines.push('');
      lines.push(`🔴 <b>Out of Stock (${outOfStock.length})</b>`);
      for (const item of outOfStock) {
        const meta = [item.categoryFullPath, item.upc].filter(Boolean).join(' · ');
        lines.push(
          `• <b>${escapeHtml(item.name)}</b> — <b>0 ${escapeHtml(item.baseUnit)}</b>` +
            (meta ? `\n   <i>${escapeHtml(meta)}</i>` : ''),
        );
      }
    }

    if (lowStock.length > 0) {
      lines.push('');
      lines.push(`🟡 <b>Low Stock (${lowStock.length})</b>`);
      for (const item of lowStock) {
        const meta = [item.categoryFullPath, item.upc].filter(Boolean).join(' · ');
        lines.push(
          `• <b>${escapeHtml(item.name)}</b> — <b>${item.newQuantity} ${escapeHtml(item.baseUnit)} left</b> (min: ${item.lowStockThreshold})` +
            (meta ? `\n   <i>${escapeHtml(meta)}</i>` : ''),
        );
      }
    }

    await this.sendMessage(lines.join('\n'));
  },

  async sendStockSummary(
    summary: {
      storeName?: string;
      outOfStockCount: number;
      lowStockCount: number;
      items: StockSummaryItem[];
      title?: string;
    },
    targetChatId?: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const { storeName, outOfStockCount, lowStockCount, items, title } = summary;
    const total = outOfStockCount + lowStockCount;

    const lines: string[] = [];
    lines.push(
      `📦 <b>${escapeHtml(title ?? 'Stock Alerts Summary')}</b>${storeName ? ` — ${escapeHtml(storeName)}` : ''}`,
    );
    lines.push(`🕒 ${formatTimestamp()}`);

    if (total === 0) {
      lines.push('');
      lines.push('✅ All tracked stock levels look healthy. No out-of-stock or low-stock items.');
      return this.sendMessage(lines.join('\n'), targetChatId);
    }

    lines.push(
      `🔴 Out of Stock: <b>${outOfStockCount}</b>  |  🟡 Low Stock: <b>${lowStockCount}</b>`,
    );

    const outItems = items.filter((i) => i.status === 'out_of_stock');
    const lowItems = items.filter((i) => i.status === 'low_stock');

    if (outItems.length > 0) {
      lines.push('');
      lines.push('🔴 <b>Out of Stock</b>');
      for (const item of outItems) {
        const meta = [item.categoryFullPath, item.upc].filter(Boolean).join(' · ');
        lines.push(
          `• <b>${escapeHtml(item.name)}</b>` + (meta ? ` — <i>${escapeHtml(meta)}</i>` : ''),
        );
      }
    }

    if (lowItems.length > 0) {
      lines.push('');
      lines.push('🟡 <b>Low Stock</b>');
      for (const item of lowItems) {
        const meta = [item.categoryFullPath, item.upc].filter(Boolean).join(' · ');
        lines.push(
          `• <b>${escapeHtml(item.name)}</b> — <b>${item.quantity} left</b>` +
            (meta ? ` (<i>${escapeHtml(meta)}</i>)` : ''),
        );
      }
    }

    const remaining = total - items.length;
    if (remaining > 0) {
      lines.push('');
      lines.push(`…and <b>${remaining}</b> more item(s) in POS.`);
    }

    return this.sendMessage(lines.join('\n'), targetChatId);
  },

  async sendOutOfStockSummary(
    summary: {
      storeName?: string;
      outOfStockCount: number;
      items: StockSummaryItem[];
    },
    targetChatId?: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const lines: string[] = [];
    lines.push(
      `🔴 <b>Out of Stock Items</b>${summary.storeName ? ` — ${escapeHtml(summary.storeName)}` : ''}`,
    );
    lines.push(`🕒 ${formatTimestamp()}`);

    if (summary.outOfStockCount === 0) {
      lines.push('');
      lines.push('✅ Great news! No items are currently out of stock.');
      return this.sendMessage(lines.join('\n'), targetChatId);
    }

    lines.push(`Total Out of Stock: <b>${summary.outOfStockCount}</b>`);
    lines.push('');

    for (const item of summary.items) {
      const meta = [item.categoryFullPath, item.upc].filter(Boolean).join(' · ');
      lines.push(
        `• <b>${escapeHtml(item.name)}</b>` + (meta ? ` — <i>${escapeHtml(meta)}</i>` : ''),
      );
    }

    const remaining = summary.outOfStockCount - summary.items.length;
    if (remaining > 0) {
      lines.push('');
      lines.push(`…and <b>${remaining}</b> more out-of-stock item(s) in POS.`);
    }

    return this.sendMessage(lines.join('\n'), targetChatId);
  },

  async sendTodaySalesSummary(
    params: {
      storeName?: string;
      sales: TodaySalesSummary;
    },
    targetChatId?: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const { storeName, sales } = params;
    const lines: string[] = [];
    lines.push(
      `💰 <b>Today's Sales Summary</b>${storeName ? ` — ${escapeHtml(storeName)}` : ''}`,
    );
    lines.push(`📅 ${escapeHtml(sales.dateLabel)}  |  🕒 ${formatTimestamp()}`);
    lines.push('');

    if (sales.ordersCount === 0) {
      lines.push('No completed sales recorded yet today.');
      return this.sendMessage(lines.join('\n'), targetChatId);
    }

    lines.push(`🧾 Completed Orders: <b>${sales.ordersCount}</b>`);
    lines.push(`📦 Units Sold: <b>${sales.itemsSoldCount}</b>`);
    lines.push(
      `💵 Revenue: <b>${formatMoney(sales.totalRevenueUsd)}</b> (${formatKhr(sales.totalRevenueKhr)})`,
    );
    lines.push(`📈 Est. Profit: <b>${formatMoney(sales.totalProfitUsd)}</b>`);

    const methodParts: string[] = [];
    if (sales.byPaymentMethod.cash > 0) {
      methodParts.push(`Cash: ${formatMoney(sales.byPaymentMethod.cash)}`);
    }
    if (sales.byPaymentMethod.khqr > 0) {
      methodParts.push(`KHQR: ${formatMoney(sales.byPaymentMethod.khqr)}`);
    }
    if (sales.byPaymentMethod.card > 0) {
      methodParts.push(`Card: ${formatMoney(sales.byPaymentMethod.card)}`);
    }
    if (methodParts.length > 0) {
      lines.push(`💳 ${methodParts.join(' · ')}`);
    }

    return this.sendMessage(lines.join('\n'), targetChatId);
  },

  async sendEndOfDayDigest(
    params: {
      storeName?: string;
      sales: TodaySalesSummary;
      stock: {
        outOfStockCount: number;
        lowStockCount: number;
        items: StockSummaryItem[];
      };
    },
    targetChatId?: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const { storeName, sales, stock } = params;
    const lines: string[] = [];
    lines.push(
      `📊 <b>Daily Closing Digest</b>${storeName ? ` — ${escapeHtml(storeName)}` : ''}`,
    );
    lines.push(`📅 ${escapeHtml(sales.dateLabel)}  |  🕒 ${formatTimestamp()}`);

    lines.push('');
    lines.push('<b>💰 Sales Today</b>');
    if (sales.ordersCount === 0) {
      lines.push('• No completed sales today.');
    } else {
      lines.push(`• Orders: <b>${sales.ordersCount}</b> (${sales.itemsSoldCount} units)`);
      lines.push(
        `• Revenue: <b>${formatMoney(sales.totalRevenueUsd)}</b> (${formatKhr(sales.totalRevenueKhr)})`,
      );
      lines.push(`• Est. Profit: <b>${formatMoney(sales.totalProfitUsd)}</b>`);
    }

    const totalAlerts = stock.outOfStockCount + stock.lowStockCount;
    lines.push('');
    lines.push('<b>📦 Stock Status</b>');
    if (totalAlerts === 0) {
      lines.push('✅ All tracked items are well stocked.');
    } else {
      lines.push(
        `🔴 Out of Stock: <b>${stock.outOfStockCount}</b>  |  🟡 Low Stock: <b>${stock.lowStockCount}</b>`,
      );

      const outItems = stock.items.filter((i) => i.status === 'out_of_stock').slice(0, 10);
      const lowItems = stock.items.filter((i) => i.status === 'low_stock').slice(0, 10);

      if (outItems.length > 0) {
        lines.push('');
        lines.push('🔴 <b>Out of Stock</b>');
        for (const item of outItems) {
          lines.push(`• <b>${escapeHtml(item.name)}</b>`);
        }
      }

      if (lowItems.length > 0) {
        lines.push('');
        lines.push('🟡 <b>Low Stock</b>');
        for (const item of lowItems) {
          lines.push(`• <b>${escapeHtml(item.name)}</b> — <b>${item.quantity} left</b>`);
        }
      }

      const shown = outItems.length + lowItems.length;
      if (totalAlerts > shown) {
        lines.push(`<i>…and ${totalAlerts - shown} more item(s). Send /stock for full list.</i>`);
      }
    }

    return this.sendMessage(lines.join('\n'), targetChatId);
  },

  async sendHelpMessage(targetChatId?: string): Promise<{ ok: boolean; error?: string }> {
    const config = getTelegramConfig();
    const scheduleText =
      config.dailyTimes.length > 0
        ? config.dailyTimes.join(', ') + ` (${config.timezone})`
        : 'Disabled';

    const lines = [
      '🤖 <b>POS Stock Alert Bot Commands</b>',
      '',
      '/stock — Full Out of Stock &amp; Low Stock list',
      '/out — Out of Stock items only',
      '/today — Today\'s sales &amp; profit summary',
      '/digest — Combined sales + stock closing digest',
      '/help — Show this help menu',
      '',
      `⏰ <b>Daily Auto-Alerts:</b> ${escapeHtml(scheduleText)}`,
      '⚡ <b>Real-Time Alerts:</b> Automatic whenever a sale or edit drops stock low/out.',
    ];

    return this.sendMessage(lines.join('\n'), targetChatId);
  },
};
