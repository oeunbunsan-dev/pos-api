import { Elysia } from 'elysia';
import { authPlugin, requireAuth, requireDynamicPermission } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import { auditLogsService, buildAuditContext } from '@/modules/audit-logs/audit-logs.service';
import { updateSettingsSchema } from './settings.schema';
import { settingsService } from './settings.service';

const sampleSettings = {
  storeName: 'POS System',
  storeSubtitle: 'SMALL Operation',
  locale: 'km',
  khmerFont: 'kantumruy-pro',
  englishFont: 'google-sans',
  khrRate: 4100,
  updatedAt: '2026-12-04T09:00:00.000Z',
};

export const settingsController = new Elysia({
  prefix: '/settings',
  tags: ['Settings'],
})
  .use(authPlugin)
  .get(
    '/',
    async ({ currentUser }) => {
      requireAuth(currentUser);
      return settingsService.get();
    },
    {
      detail: {
        summary: 'Get store settings (locale, fonts, store info, KHR exchange rate)',
        responses: {
          200: jsonResponse('Current store settings', sampleSettings),
          401: errorResponses[401],
        },
      },
    },
  )
  .patch(
    '/',
    async ({ body, currentUser, request }) => {
      const actor = await requireDynamicPermission(currentUser, 'settings', 'edit');
      const before = await settingsService.get();
      const updated = await settingsService.update(body);
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'settings.update',
        entityType: 'settings',
        entityId: 'default',
        summary: `Updated store settings (${Object.keys(body).join(', ')})`,
        before: {
          storeName: before.storeName,
          storeSubtitle: before.storeSubtitle,
          locale: before.locale,
          khmerFont: before.khmerFont,
          englishFont: before.englishFont,
          khrRate: before.khrRate,
          invoiceConfig: before.invoiceConfig,
        },
        after: {
          storeName: updated.storeName,
          storeSubtitle: updated.storeSubtitle,
          locale: updated.locale,
          khmerFont: updated.khmerFont,
          englishFont: updated.englishFont,
          khrRate: updated.khrRate,
          invoiceConfig: updated.invoiceConfig,
        },
      });
      return updated;
    },
    {
      body: updateSettingsSchema,
      detail: {
        summary: 'Update store settings',
        description: 'Updates store profile, language locale, Khmer/English fonts, or KHR rate.',
        responses: {
          200: jsonResponse('Updated store settings', sampleSettings),
          401: errorResponses[401],
        },
      },
    },
  )
  .post(
    '/sync-exchange-rate',
    async ({ currentUser, request }) => {
      const actor = await requireDynamicPermission(currentUser, 'settings', 'edit');
      const before = await settingsService.get();
      const result = await settingsService.syncExchangeRate();
      if (result.synced && result.khrRate !== before.khrRate) {
        await auditLogsService.record({
          ...buildAuditContext(request, actor),
          action: 'settings.update',
          entityType: 'settings',
          entityId: 'default',
          summary: `Synced live KHR exchange rate (${before.khrRate} → ${result.khrRate} ៛ via ${result.source})`,
          before: { khrRate: before.khrRate },
          after: { khrRate: result.khrRate, source: result.source },
        });
      }
      return result;
    },
    {
      detail: {
        summary: 'Sync live USD→KHR exchange rate with manual fallback',
        description:
          'Fetches the latest USD→KHR exchange rate from live providers and persists it to store settings. Falls back gracefully to the saved manual rate if offline.',
        responses: {
          200: jsonResponse('Exchange rate sync result', {
            synced: true,
            source: 'open.er-api.com',
            khrRate: 4065,
            message: 'Synced live USD→KHR rate (4065 ៛) from open.er-api.com',
            settings: sampleSettings,
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  );
