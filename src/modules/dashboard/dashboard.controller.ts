import { Elysia } from 'elysia';
import { authPlugin, requireDynamicPermission } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import { salesChartQuerySchema } from './dashboard.schema';
import { dashboardService } from './dashboard.service';

export const dashboardController = new Elysia({
  prefix: '/dashboard',
  tags: ['Dashboard'],
})
  .use(authPlugin)
  .get(
    '/summary',
    async ({ currentUser }) => {
      await requireDynamicPermission(currentUser, 'dashboard', 'view');
      return dashboardService.getSummary();
    },
    {
      detail: {
        summary: 'Get dashboard KPI summary cards',
        description:
          'Returns total completed sales, customers, items, item kits, and 30-day trend percentages.',
        responses: {
          200: jsonResponse('Dashboard KPI metrics', {
            totalSales: 970,
            totalSalesTrend: '+12.4%',
            totalCustomers: 80,
            totalCustomersTrend: '+6.2%',
            totalItems: 38,
            newItemsCount: 3,
            totalItemKits: 11,
          }),
          401: errorResponses[401],
        },
      },
    },
  )
  .get(
    '/sales-chart',
    async ({ query, currentUser }) => {
      await requireDynamicPermission(currentUser, 'dashboard', 'view');
      return dashboardService.getSalesChart(query.period ?? 'month');
    },
    {
      query: salesChartQuerySchema,
      detail: {
        summary: 'Get sales chart series for month or week period',
        description:
          'Returns daily revenue & order count series along with total revenue and peak day.',
        responses: {
          200: jsonResponse('Sales chart series', {
            period: 'month',
            totalRevenue: 47690,
            peak: { label: '04', sales: 30450, orders: 248 },
            data: [{ label: '01', sales: 4250, orders: 42 }],
          }),
          401: errorResponses[401],
        },
      },
    },
  )
  .get(
    '/stock-alerts',
    async ({ currentUser }) => {
      await requireDynamicPermission(currentUser, 'dashboard', 'view');
      return dashboardService.getStockAlerts(8);
    },
    {
      detail: {
        summary: 'Get out-of-stock and low-stock item alerts',
        description:
          'Returns total counts of out-of-stock and low-stock items along with the top items needing restock.',
        responses: {
          200: jsonResponse('Stock alerts summary', {
            outOfStockCount: 2,
            lowStockCount: 4,
            items: [
              {
                id: '550e8400-e29b-41d4-a716-446655440010',
                name: 'Origin Serum',
                upc: '885100000001',
                categoryFullPath: 'skincare',
                quantity: 0,
                lowStockThreshold: 5,
                imageUrl: null,
                status: 'out_of_stock',
              },
            ],
          }),
          401: errorResponses[401],
        },
      },
    },
  )
  .post(
    '/stock-alerts/telegram',
    async ({ currentUser }) => {
      await requireDynamicPermission(currentUser, 'dashboard', 'view');
      return dashboardService.sendStockAlertsToTelegram();
    },
    {
      detail: {
        summary: 'Send current stock alerts summary to Telegram',
        description:
          'Pushes a summary of all out-of-stock and low-stock items to the configured Telegram chat.',
        responses: {
          200: jsonResponse('Telegram stock alert sent', {
            sent: true,
            outOfStockCount: 4,
            lowStockCount: 13,
            message: 'Stock alerts sent to Telegram',
          }),
          400: errorResponses[400],
          401: errorResponses[401],
        },
      },
    },
  );
