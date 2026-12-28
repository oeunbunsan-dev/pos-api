import { integer, jsonb, pgEnum, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core';

export const storeLocaleEnum = pgEnum('store_locale', ['km', 'en']);
export const khmerFontEnum = pgEnum('khmer_font', ['kantumruy-pro', 'koulen']);
export const englishFontEnum = pgEnum('english_font', ['google-sans', 'inter']);

export const SELLER_MENU_ITEM_IDS = [
  'dashboard',
  'sales',
  'invoices',
  'customers',
  'items',
  'units',
  'suppliers',
  'receiving',
  'reports',
  'employees',
  'auditLogs',
] as const;

export type SellerMenuItemId = (typeof SELLER_MENU_ITEM_IDS)[number];

export interface SellerMenuItemConfig {
  id: SellerMenuItemId;
  visible: boolean;
  order: number;
  isDefault?: boolean;
}

export const DEFAULT_SELLER_MENU_CONFIG: SellerMenuItemConfig[] = [
  { id: 'dashboard', visible: true, order: 0, isDefault: true },
  { id: 'sales', visible: true, order: 1, isDefault: false },
  { id: 'invoices', visible: true, order: 2, isDefault: false },
  { id: 'customers', visible: true, order: 3, isDefault: false },
  { id: 'items', visible: true, order: 4, isDefault: false },
  { id: 'units', visible: false, order: 5, isDefault: false },
  { id: 'suppliers', visible: false, order: 6, isDefault: false },
  { id: 'receiving', visible: false, order: 7, isDefault: false },
  { id: 'reports', visible: false, order: 8, isDefault: false },
  { id: 'employees', visible: false, order: 9, isDefault: false },
  { id: 'auditLogs', visible: false, order: 10, isDefault: false },
];

export const storeSettings = pgTable('store_settings', {
  id: varchar('id', { length: 32 }).primaryKey().default('default'),
  storeName: varchar('store_name', { length: 150 }).notNull().default('POS System'),
  storeSubtitle: varchar('store_subtitle', { length: 150 }).notNull().default('SMALL Operation'),
  locale: storeLocaleEnum('locale').notNull().default('km'),
  khmerFont: khmerFontEnum('khmer_font').notNull().default('kantumruy-pro'),
  englishFont: englishFontEnum('english_font').notNull().default('google-sans'),
  khrRate: integer('khr_rate').notNull().default(4100),
  sellerMenuConfig: jsonb('seller_menu_config').$type<SellerMenuItemConfig[] | null>(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type StoreSettings = typeof storeSettings.$inferSelect;
export type NewStoreSettings = typeof storeSettings.$inferInsert;
export type StoreLocale = (typeof storeLocaleEnum.enumValues)[number];
export type KhmerFont = (typeof khmerFontEnum.enumValues)[number];
export type EnglishFont = (typeof englishFontEnum.enumValues)[number];
