import { Elysia } from 'elysia';
import { authPlugin, requireDynamicPermission } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import { reportQuerySchema, reportSalesQuerySchema } from './reports.schema';
import { reportsService } from './reports.service';

export const reportsController = new Elysia({
  prefix: '/reports',
  tags: ['Reports'],
})
  .use(authPlugin)
  .get(
    '/overview',
    async ({ query, currentUser }) => {
      await requireDynamicPermission(currentUser, 'reports', 'view');
      return reportsService.getOverview(query);
    },
    {
      query: reportQuerySchema,
      detail: {
        summary: 'Get sales & profit overview KPIs and chart',
        description: 'Requires `reports` permission or `admin` role.',
        responses: {
          200: jsonResponse('Reports overview', {
            grossSales: 4820.5,
            netProfit: 1920.25,
            transactions: 48,
            avgOrderValue: 100.43,
            profitMargin: 39.84,
            chart: [{ label: 'Mon', revenue: 640, profit: 255 }],
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .get(
    '/sales',
    async ({ query, currentUser }) => {
      await requireDynamicPermission(currentUser, 'reports', 'view');
      return reportsService.getSalesReport(query);
    },
    {
      query: reportSalesQuerySchema,
      detail: {
        summary: 'Get detailed sales rows for the selected date range',
        description: 'Requires `reports` permission or `admin` role.',
        responses: {
          200: jsonResponse('Paginated sales report', {
            data: [
              {
                id: '550e8400-e29b-41d4-a716-446655440040',
                invoiceNo: 'INV-2026-0001',
                dateTime: '2026-12-04T09:00:00.000Z',
                customer: 'សុខ សំណាង (Sok Samnang)',
                itemsCount: 4,
                paymentMethod: 'khqr',
                total: 51.0,
                profit: 24.2,
                status: 'completed',
              },
            ],
            meta: { total: 6, page: 1, limit: 20, totalPages: 1 },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .get(
    '/items',
    async ({ query, currentUser }) => {
      await requireDynamicPermission(currentUser, 'reports', 'view');
      return reportsService.getItemsReport(query);
    },
    {
      query: reportQuerySchema,
      detail: {
        summary: 'Get aggregated item performance (qty sold, revenue, cost, profit)',
        description: 'Requires `reports` permission or `admin` role.',
        responses: {
          200: jsonResponse('Item performance breakdown', {
            data: [
              {
                itemId: '550e8400-e29b-41d4-a716-446655440010',
                name: 'សេរ៉ូមវីតាមីន C (Vitamin C Serum 30ml)',
                category: 'skincare',
                qtySold: 12,
                revenue: 264.0,
                cost: 150.0,
                profit: 114.0,
              },
            ],
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .get(
    '/payments',
    async ({ query, currentUser }) => {
      await requireDynamicPermission(currentUser, 'reports', 'view');
      return reportsService.getPaymentsReport(query);
    },
    {
      query: reportQuerySchema,
      detail: {
        summary: 'Get payment method breakdown (cash, khqr, card)',
        description: 'Requires `reports` permission or `admin` role.',
        responses: {
          200: jsonResponse('Payment method breakdown', {
            data: [
              { paymentMethod: 'cash', transactions: 2, total: 112.8, share: 32.5 },
              { paymentMethod: 'khqr', transactions: 3, total: 186.2, share: 53.7 },
              { paymentMethod: 'card', transactions: 1, total: 48.0, share: 13.8 },
            ],
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  );
