import { eq } from 'drizzle-orm';
import { logger } from '@/common/logger/logger';
import { db } from '@/db';
import {
  type EnglishFont,
  type KhmerFont,
  type StoreLocale,
  type StoreSettings,
  storeSettings,
} from '@/db/schema';

const MIN_VALID_KHR_RATE = 1000;
const MAX_VALID_KHR_RATE = 10000;

async function fetchLiveUsdToKhrRate(): Promise<{ rate: number; source: string } | null> {
  const providers: Array<{
    name: string;
    url: string;
    extract: (data: unknown) => number | undefined;
  }> = [
    {
      name: 'open.er-api.com',
      url: 'https://open.er-api.com/v6/latest/USD',
      extract: (data) => {
        const rates = (data as { rates?: Record<string, unknown> })?.rates;
        return typeof rates?.KHR === 'number' ? rates.KHR : undefined;
      },
    },
    {
      name: 'currency-api',
      url: 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json',
      extract: (data) => {
        const usd = (data as { usd?: Record<string, unknown> })?.usd;
        return typeof usd?.khr === 'number' ? usd.khr : undefined;
      },
    },
  ];

  for (const provider of providers) {
    try {
      const res = await fetch(provider.url, {
        signal: AbortSignal.timeout(5000),
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) continue;
      const payload = await res.json();
      const rawRate = provider.extract(payload);
      if (
        typeof rawRate === 'number' &&
        Number.isFinite(rawRate) &&
        rawRate >= MIN_VALID_KHR_RATE &&
        rawRate <= MAX_VALID_KHR_RATE
      ) {
        return {
          rate: Math.round(rawRate),
          source: provider.name,
        };
      }
    } catch (error) {
      logger.warn({ err: error, provider: provider.name }, 'Exchange rate provider fetch failed');
    }
  }

  return null;
}

function formatSettings(s: StoreSettings) {
  return {
    storeName: s.storeName,
    storeSubtitle: s.storeSubtitle,
    locale: s.locale,
    khmerFont: s.khmerFont,
    englishFont: s.englishFont,
    khrRate: s.khrRate,
    updatedAt: s.updatedAt,
  };
}

export const settingsService = {
  async get() {
    const [existing] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.id, 'default'))
      .limit(1);

    if (existing) {
      return formatSettings(existing);
    }

    const [created] = await db
      .insert(storeSettings)
      .values({
        id: 'default',
        storeName: 'POS System',
        storeSubtitle: 'SMALL Operation',
        locale: 'km',
        khmerFont: 'kantumruy-pro',
        englishFont: 'google-sans',
        khrRate: 4100,
      })
      .onConflictDoNothing()
      .returning();

    if (created) {
      return formatSettings(created);
    }

    const [refetched] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.id, 'default'))
      .limit(1);
    return formatSettings(refetched);
  },

  async update(input: {
    storeName?: string;
    storeSubtitle?: string;
    locale?: StoreLocale;
    khmerFont?: KhmerFont;
    englishFont?: EnglishFont;
    khrRate?: number;
  }) {
    // Ensure default row exists
    await this.get();

    const updates: Partial<typeof storeSettings.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (input.storeName !== undefined) updates.storeName = input.storeName.trim();
    if (input.storeSubtitle !== undefined) updates.storeSubtitle = input.storeSubtitle.trim();
    if (input.locale !== undefined) updates.locale = input.locale;
    if (input.khmerFont !== undefined) updates.khmerFont = input.khmerFont;
    if (input.englishFont !== undefined) updates.englishFont = input.englishFont;
    if (input.khrRate !== undefined) updates.khrRate = input.khrRate;

    const [updated] = await db
      .update(storeSettings)
      .set(updates)
      .where(eq(storeSettings.id, 'default'))
      .returning();

    return formatSettings(updated);
  },

  async syncExchangeRate() {
    const current = await this.get();
    const live = await fetchLiveUsdToKhrRate();

    if (!live) {
      return {
        synced: false,
        source: 'manual-fallback',
        khrRate: current.khrRate,
        message: 'Live exchange rate is unavailable. Using saved manual rate.',
        settings: current,
      };
    }

    const updated = await this.update({ khrRate: live.rate });
    return {
      synced: true,
      source: live.source,
      khrRate: updated.khrRate,
      message: `Synced live USD→KHR rate (${updated.khrRate} ៛) from ${live.source}`,
      settings: updated,
    };
  },
};
