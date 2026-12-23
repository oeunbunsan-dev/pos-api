import { integer, pgEnum, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core';

export const storeLocaleEnum = pgEnum('store_locale', ['km', 'en']);
export const khmerFontEnum = pgEnum('khmer_font', ['kantumruy-pro', 'koulen']);
export const englishFontEnum = pgEnum('english_font', ['google-sans', 'inter']);

export const storeSettings = pgTable('store_settings', {
  id: varchar('id', { length: 32 }).primaryKey().default('default'),
  storeName: varchar('store_name', { length: 150 }).notNull().default('POS System'),
  storeSubtitle: varchar('store_subtitle', { length: 150 }).notNull().default('SMALL Operation'),
  locale: storeLocaleEnum('locale').notNull().default('km'),
  khmerFont: khmerFontEnum('khmer_font').notNull().default('kantumruy-pro'),
  englishFont: englishFontEnum('english_font').notNull().default('google-sans'),
  khrRate: integer('khr_rate').notNull().default(4100),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type StoreSettings = typeof storeSettings.$inferSelect;
export type NewStoreSettings = typeof storeSettings.$inferInsert;
export type StoreLocale = (typeof storeLocaleEnum.enumValues)[number];
export type KhmerFont = (typeof khmerFontEnum.enumValues)[number];
export type EnglishFont = (typeof englishFontEnum.enumValues)[number];
