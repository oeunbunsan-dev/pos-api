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
});
