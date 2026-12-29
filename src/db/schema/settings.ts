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
  'categories',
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
  { id: 'categories', visible: true, order: 5, isDefault: false },
  { id: 'units', visible: false, order: 6, isDefault: false },
  { id: 'suppliers', visible: false, order: 7, isDefault: false },
  { id: 'receiving', visible: false, order: 8, isDefault: false },
  { id: 'reports', visible: false, order: 9, isDefault: false },
  { id: 'employees', visible: false, order: 10, isDefault: false },
  { id: 'auditLogs', visible: false, order: 11, isDefault: false },
];

export interface InvoiceConfig {
  shopTitle: string;
  shopAddress: string;
  invoiceTitleKh: string;
  invoiceTitleEn: string;
  phoneLine1: string;
  phoneLine2: string;
  defaultSellerName: string;
  showBankInfo: boolean;
  bankLabel: string;
  bankAccount: string;
  bankAccountName: string;
  qrImageUrl: string;
  footerNote: string;
  sellerSignatureLabel: string;
  receiverSignatureLabel: string;
  showExchangeRate: boolean;
  rowsPerPage: number;
  headerTextColor: string;
  tableHeaderBgColor: string;
  tableHeaderTextColor: string;
  borderColor: string;
  priceTextColor: string;
  discountTextColor: string;
  totalTextColor: string;
  paidTextColor: string;
  debtTextColor: string;
}

export const DEFAULT_INVOICE_CONFIG: InvoiceConfig = {
  shopTitle: 'មានលក់គ្រឿងបន្លាស់ម៉ូតូ និងប្រេងម៉ាស៊ីនគ្រប់ប្រភេទ',
  shopAddress: 'ក្នុងបុរីត្រពាំងថ្លឹង',
  invoiceTitleKh: 'វិក្កយបត្រ',
  invoiceTitleEn: 'INVOICE',
  phoneLine1: '095 28 13 28 / 093 28 13 28',
  phoneLine2: '015 28 13 28',
  defaultSellerName: 'NAICHY',
  showBankInfo: true,
  bankLabel: 'ABA ($)',
  bankAccount: '002 020 691',
  bankAccountName: 'Naychi NY',
  qrImageUrl: '',
  footerNote: '',
  sellerSignatureLabel: 'អ្នកលក់',
  receiverSignatureLabel: 'អ្នកទទួល',
  showExchangeRate: true,
  rowsPerPage: 14,
  headerTextColor: '#111111',
  tableHeaderBgColor: '#ffffff',
  tableHeaderTextColor: '#111111',
  borderColor: '#111111',
  priceTextColor: '#b91c1c',
  discountTextColor: '#15803d',
  totalTextColor: '#b91c1c',
  paidTextColor: '#111111',
  debtTextColor: '#dc2626',
};

export const storeSettings = pgTable('store_settings', {
  id: varchar('id', { length: 32 }).primaryKey().default('default'),
  storeName: varchar('store_name', { length: 150 }).notNull().default('POS System'),
  storeSubtitle: varchar('store_subtitle', { length: 150 }).notNull().default('SMALL Operation'),
  locale: storeLocaleEnum('locale').notNull().default('km'),
  khmerFont: khmerFontEnum('khmer_font').notNull().default('kantumruy-pro'),
  englishFont: englishFontEnum('english_font').notNull().default('google-sans'),
  khrRate: integer('khr_rate').notNull().default(4100),
  sellerMenuConfig: jsonb('seller_menu_config').$type<SellerMenuItemConfig[] | null>(),
  invoiceConfig: jsonb('invoice_config').$type<InvoiceConfig | null>(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type StoreSettings = typeof storeSettings.$inferSelect;
export type NewStoreSettings = typeof storeSettings.$inferInsert;
export type StoreLocale = (typeof storeLocaleEnum.enumValues)[number];
export type KhmerFont = (typeof khmerFontEnum.enumValues)[number];
export type EnglishFont = (typeof englishFontEnum.enumValues)[number];
