import { t } from 'elysia';

export const updateSettingsSchema = t.Object({
  storeName: t.Optional(
    t.String({ minLength: 1, maxLength: 150, description: 'Store display name', examples: ['POS System'] }),
  ),
  storeSubtitle: t.Optional(
    t.String({
      minLength: 1,
      maxLength: 150,
      description: 'Store subtitle shown in sidebar/receipts',
      examples: ['SMALL Operation'],
    }),
  ),
  locale: t.Optional(
    t.Union([t.Literal('km'), t.Literal('en')], {
      description: 'UI language locale (km = Khmer, en = English)',
      examples: ['km'],
    }),
  ),
  khmerFont: t.Optional(
    t.Union([t.Literal('kantumruy-pro'), t.Literal('koulen')], {
      description: 'Preferred Khmer UI font',
      examples: ['kantumruy-pro'],
    }),
  ),
  englishFont: t.Optional(
    t.Union([t.Literal('google-sans'), t.Literal('inter')], {
      description: 'Preferred English UI font',
      examples: ['google-sans'],
    }),
  ),
  khrRate: t.Optional(
    t.Integer({
      minimum: 100,
      maximum: 100000,
      description: 'USD to KHR exchange rate used in POS register',
      examples: [4100],
    }),
  ),
  invoiceConfig: t.Optional(
    t.Object({
      shopTitle: t.Optional(t.String({ maxLength: 255 })),
      shopAddress: t.Optional(t.String({ maxLength: 255 })),
      invoiceTitleKh: t.Optional(t.String({ maxLength: 100 })),
      invoiceTitleEn: t.Optional(t.String({ maxLength: 100 })),
      phoneLine1: t.Optional(t.String({ maxLength: 120 })),
      phoneLine2: t.Optional(t.String({ maxLength: 120 })),
      defaultSellerName: t.Optional(t.String({ maxLength: 100 })),
      showBankInfo: t.Optional(t.Boolean()),
      bankLabel: t.Optional(t.String({ maxLength: 80 })),
      bankAccount: t.Optional(t.String({ maxLength: 80 })),
      bankAccountName: t.Optional(t.String({ maxLength: 120 })),
      qrImageUrl: t.Optional(t.String({ maxLength: 500 })),
      footerNote: t.Optional(t.String({ maxLength: 500 })),
      sellerSignatureLabel: t.Optional(t.String({ maxLength: 80 })),
      receiverSignatureLabel: t.Optional(t.String({ maxLength: 80 })),
      showExchangeRate: t.Optional(t.Boolean()),
      rowsPerPage: t.Optional(t.Integer({ minimum: 6, maximum: 25 })),
      headerTextColor: t.Optional(t.String({ pattern: '^#[0-9a-fA-F]{6}$' })),
      tableHeaderBgColor: t.Optional(t.String({ pattern: '^#[0-9a-fA-F]{6}$' })),
      tableHeaderTextColor: t.Optional(t.String({ pattern: '^#[0-9a-fA-F]{6}$' })),
      borderColor: t.Optional(t.String({ pattern: '^#[0-9a-fA-F]{6}$' })),
      priceTextColor: t.Optional(t.String({ pattern: '^#[0-9a-fA-F]{6}$' })),
      discountTextColor: t.Optional(t.String({ pattern: '^#[0-9a-fA-F]{6}$' })),
      totalTextColor: t.Optional(t.String({ pattern: '^#[0-9a-fA-F]{6}$' })),
      paidTextColor: t.Optional(t.String({ pattern: '^#[0-9a-fA-F]{6}$' })),
      debtTextColor: t.Optional(t.String({ pattern: '^#[0-9a-fA-F]{6}$' })),
    }),
  ),
});
