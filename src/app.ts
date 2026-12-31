import { cors } from '@elysiajs/cors';
import { swagger } from '@elysiajs/swagger';
import { Elysia } from 'elysia';
import { errorHandler } from '@/common/errors/app-error';
import { loggerPlugin } from '@/common/plugins/logger.plugin';
import { env } from '@/config/env';
import { auditLogsController } from '@/modules/audit-logs/audit-logs.controller';
import { authController } from '@/modules/auth/auth.controller';
import { backupController } from '@/modules/backup/backup.controller';
import { categoriesController } from '@/modules/categories/categories.controller';
import { customersController } from '@/modules/customers/customers.controller';
import { dashboardController } from '@/modules/dashboard/dashboard.controller';
import { databaseController } from '@/modules/database/database.controller';
import { employeesController } from '@/modules/employees/employees.controller';
import { healthController } from '@/modules/health/health.controller';
import { inventoryController } from '@/modules/inventory/inventory.controller';
import { itemsController } from '@/modules/items/items.controller';
import { ordersController } from '@/modules/orders/orders.controller';
import { productsController } from '@/modules/products/products.controller';
import { receivingsController } from '@/modules/receivings/receivings.controller';
import { reportsController } from '@/modules/reports/reports.controller';
import { rolesController } from '@/modules/roles/roles.controller';
import { salesController } from '@/modules/sales/sales.controller';
import { settingsController } from '@/modules/settings/settings.controller';
import { suppliersController } from '@/modules/suppliers/suppliers.controller';
import { unitsController } from '@/modules/units/units.controller';
import {
  uploadsController,
  uploadsStaticController,
} from '@/modules/uploads/uploads.controller';

// Resolve CORS origin test
function resolveCorsOrigin() {
  if (env.CORS_ORIGIN === '*') {
    return true;
  }
  const configured = env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return Array.from(new Set(['http://localhost:3000', ...configured]));
}

const API_DESCRIPTION = `
Point of Sale (POS) REST API built with **ElysiaJS**, **Bun**, **Drizzle ORM**, and **PostgreSQL**.

### Authentication
Most endpoints require a JWT Bearer token in the \`Authorization\` header:
\`\`\`
Authorization: Bearer <accessToken>
\`\`\`
Use **\`POST /api/v1/auth/login\`** with the seeded admin account to obtain tokens:
- **Email**: \`admin@pos.local\`
- **Password**: \`Admin123!\`

### Standard Conventions
- **Pagination**: \`{ "data": [...], "meta": { "total": 80, "page": 1, "limit": 9, "totalPages": 9 } }\`
- **Errors**: \`{ "success": false, "message": "Human-readable error message", "statusCode": 400, "error": { "code": "BAD_REQUEST", "message": "..." } }\`
- **Permissions**: \`sales\`, \`items\`, \`customers\`, \`suppliers\`, \`receiving\`, \`reports\`, \`employees\` (the \`admin\` role bypasses permission checks).
`.trim();

export function createApp() {
  return new Elysia({ name: 'pos-api' })
    .use(
      cors({
        origin: resolveCorsOrigin(),
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Authorization', 'Content-Type', 'X-Request-Id'],
        exposeHeaders: ['X-Request-Id'],
        credentials: true,
      }),
    )
    .use(loggerPlugin)
    .use(
      swagger({
        path: '/docs',
        exclude: [/^\/api\/v1\/products/, /^\/api\/v1\/inventory/, /^\/api\/v1\/orders/],
        documentation: {
          info: {
            title: 'POS API',
            version: '1.0.0',
            description: API_DESCRIPTION,
          },
          servers: [
            {
              url: `http://localhost:${env.PORT}`,
              description: 'Local Development Server',
            },
          ],
          tags: [
            { name: 'Auth', description: 'Authentication, JWT refresh rotation, and session profile' },
            { name: 'Dashboard', description: 'KPI summary cards and sales trend charts' },
            { name: 'Customers', description: 'Customer directory with UTF-8 Khmer & English support' },
            { name: 'Items', description: 'Item catalog, categories, kits, and duplication' },
            { name: 'Suppliers', description: 'Supplier directory and credit balances' },
            { name: 'Sales', description: 'POS register checkout, receipts, KHR conversion, and refunds' },
            { name: 'Receiving', description: 'Stock-in receiving and supplier returns' },
            { name: 'Reports', description: 'Sales, profit, item performance, and payment analytics' },
            { name: 'Employees', description: 'Staff accounts, roles, and module-level permissions' },
            { name: 'Roles', description: 'Super Admin dynamic role CRUD permission matrix and role counts' },
            { name: 'Settings', description: 'Store profile, Khmer/English locale & fonts, and KHR rate' },
            { name: 'Uploads', description: 'Image uploads for items, avatars, and profiles' },
            { name: 'Audit Logs', description: 'Admin-only immutable POS activity and accountability trail' },
            { name: 'Backup', description: 'Developer-only full JSON database backup and restore' },
            { name: 'Database', description: 'Developer-only live PostgreSQL schema & ER relationship introspection' },
            { name: 'Health', description: 'Service and database health checks' },
          ],
          components: {
            securitySchemes: {
              bearerAuth: {
                type: 'http',
                scheme: 'bearer',
                bearerFormat: 'JWT',
                description: 'Paste the `accessToken` returned by `POST /api/v1/auth/login`',
              },
            },
            schemas: {
              PaginationMeta: {
                type: 'object',
                properties: {
                  total: { type: 'integer', example: 80 },
                  page: { type: 'integer', example: 1 },
                  limit: { type: 'integer', example: 9 },
                  totalPages: { type: 'integer', example: 9 },
                },
              },
              ErrorResponse: {
                type: 'object',
                properties: {
                  success: { type: 'boolean', example: false },
                  message: { type: 'string', example: 'Human-readable error message' },
                  statusCode: { type: 'integer', example: 400 },
                  error: {
                    type: 'object',
                    properties: {
                      code: { type: 'string', example: 'BAD_REQUEST' },
                      message: { type: 'string', example: 'Human-readable error message' },
                    },
                  },
                },
              },
            },
          },
          security: [{ bearerAuth: [] }],
        },
      }),
    )
    .use(errorHandler)
    .get(
      '/',
      () => ({
        name: 'pos-api',
        version: '1.0.0',
        docs: '/docs',
        health: '/health',
      }),
      {
        detail: {
          tags: ['Health'],
          summary: 'API metadata',
          security: [],
        },
      },
    )
    .use(healthController)
    .use(uploadsStaticController)
    .group('/api/v1', (api) =>
      api
        .use(authController)
        .use(dashboardController)
        .use(customersController)
        .use(itemsController)
        .use(categoriesController)
        .use(unitsController)
        .use(suppliersController)
        .use(salesController)
        .use(receivingsController)
        .use(reportsController)
        .use(employeesController)
        .use(rolesController)
        .use(settingsController)
        .use(uploadsController)
        .use(auditLogsController)
        .use(backupController)
        .use(databaseController)
        // Legacy routes preserved for backward compatibility
        .use(productsController)
        .use(inventoryController)
        .use(ordersController),
    );
}

export type App = ReturnType<typeof createApp>;
