import { Elysia } from 'elysia';
import { authPlugin, requireDynamicPermission } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import {
  bulkDeleteSuppliersSchema,
  createSupplierSchema,
  listSuppliersQuerySchema,
  priceComparisonQuerySchema,
  supplierHistoryQuerySchema,
  supplierIdParamSchema,
  updateSupplierSchema,
} from './suppliers.schema';
import { suppliersService } from './suppliers.service';

const sampleSupplier = {
  id: '550e8400-e29b-41d4-a716-446655440030',
  personId: 1,
  companyName: 'ក្រុមហ៊ុន អង្គរ ប៊ីយូធី (Angkor Beauty Supply)',
  contactName: 'ហេង សុផល',
  email: 'orders@angkorbeauty.kh',
  phoneNumber: '023 880 111',
  accountNumber: 'SUP-1001',
  location: 'Phnom Penh',
  address: 'Russian Blvd, Sen Sok, Phnom Penh',
  balance: 450,
  createdAt: '2026-12-04T09:00:00.000Z',
  updatedAt: '2026-12-04T09:00:00.000Z',
};

export const suppliersController = new Elysia({
  prefix: '/suppliers',
  tags: ['Suppliers'],
})
  .use(authPlugin)
  .get(
    '/',
    async ({ query, currentUser }) => {
      await requireDynamicPermission(currentUser, 'suppliers', 'view');
      const { items, meta } = await suppliersService.list(query);
      return { data: items, meta };
    },
    {
      query: listSuppliersQuerySchema,
      detail: {
        summary: 'List suppliers with search, location filter, and pagination',
        responses: {
          200: jsonResponse('Paginated supplier list', {
            data: [sampleSupplier],
            meta: { total: 4, page: 1, limit: 8, totalPages: 1 },
          }),
          401: errorResponses[401],
        },
      },
    },
  )
  .get(
    '/price-comparison',
    async ({ query, currentUser }) => {
      await requireDynamicPermission(currentUser, 'suppliers', 'view');
      const { summary, items, meta } = await suppliersService.getPriceComparison(query);
      return { data: { summary, items }, meta };
    },
    {
      query: priceComparisonQuerySchema,
      detail: {
        summary: 'Compare item purchase prices across suppliers',
        responses: {
          200: jsonResponse('Cross-supplier item price comparison', {
            data: { summary: { totalTrackedItems: 0, totalComparableItems: 0, avgSavingsPercent: 0 }, items: [] },
            meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
          }),
          401: errorResponses[401],
        },
      },
    },
  )
  .get(
    '/:id/history',
    async ({ params, query, currentUser }) => {
      await requireDynamicPermission(currentUser, 'suppliers', 'view');
      const { supplier, summary, receivings, suppliedItems, meta } =
        await suppliersService.getHistory(params.id, query);
      return {
        data: { supplier, summary, receivings, suppliedItems },
        meta,
      };
    },
    {
      params: supplierIdParamSchema,
      query: supplierHistoryQuerySchema,
      detail: {
        summary: 'Get receiving history and supplied item price benchmarks for a supplier',
        responses: {
          200: jsonResponse('Supplier history details', {
            data: {
              supplier: sampleSupplier,
              summary: {
                totalOrders: 0,
                receiveOrders: 0,
                returnOrders: 0,
                totalPurchased: 0,
                totalReturned: 0,
                netSpent: 0,
                totalUnitsReceived: 0,
                distinctItemsCount: 0,
                lastOrderAt: null,
              },
              receivings: [],
              suppliedItems: [],
            },
            meta: { total: 0, page: 1, limit: 10, totalPages: 0 },
          }),
          401: errorResponses[401],
          404: errorResponses[404],
        },
      },
    },
  )
  .get(
    '/:id',
    async ({ params, currentUser }) => {
      await requireDynamicPermission(currentUser, 'suppliers', 'view');
      const supplier = await suppliersService.getById(params.id);
      return { data: supplier };
    },
    {
      params: supplierIdParamSchema,
      detail: {
        summary: 'Get supplier by ID',
        responses: {
          200: jsonResponse('Supplier record', { data: sampleSupplier }),
          401: errorResponses[401],
          404: errorResponses[404],
        },
      },
    },
  )
  .post(
    '/',
    async ({ body, currentUser, set }) => {
      await requireDynamicPermission(currentUser, 'suppliers', 'create');
      const supplier = await suppliersService.create(body);
      set.status = 201;
      return { message: 'Supplier created', data: supplier };
    },
    {
      body: createSupplierSchema,
      detail: {
        summary: 'Create a new supplier',
        description: 'Requires `suppliers` permission or `admin` role.',
        responses: {
          201: jsonResponse('Supplier created', {
            message: 'Supplier created',
            data: sampleSupplier,
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .post(
    '/bulk-delete',
    async ({ body, currentUser }) => {
      await requireDynamicPermission(currentUser, 'suppliers', 'delete');
      const result = await suppliersService.bulkRemove(body.ids);
      return { message: 'Suppliers deleted', data: result };
    },
    {
      body: bulkDeleteSuppliersSchema,
      detail: {
        summary: 'Bulk delete suppliers by IDs',
        description: 'Requires `suppliers` permission or `admin` role.',
        responses: {
          200: jsonResponse('Suppliers deleted', {
            message: 'Suppliers deleted',
            data: { deletedCount: 1, ids: [sampleSupplier.id] },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .patch(
    '/:id',
    async ({ params, body, currentUser }) => {
      await requireDynamicPermission(currentUser, 'suppliers', 'edit');
      const supplier = await suppliersService.update(params.id, body);
      return { message: 'Supplier updated', data: supplier };
    },
    {
      params: supplierIdParamSchema,
      body: updateSupplierSchema,
      detail: {
        summary: 'Update supplier details',
        description: 'Requires `suppliers` permission or `admin` role.',
        responses: {
          200: jsonResponse('Supplier updated', {
            message: 'Supplier updated',
            data: sampleSupplier,
          }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  )
  .delete(
    '/:id',
    async ({ params, currentUser }) => {
      await requireDynamicPermission(currentUser, 'suppliers', 'delete');
      await suppliersService.remove(params.id);
      return { message: 'Supplier deleted', data: { id: params.id } };
    },
    {
      params: supplierIdParamSchema,
      detail: {
        summary: 'Delete a supplier',
        description: 'Requires `suppliers` permission or `admin` role.',
        responses: {
          200: jsonResponse('Supplier deleted', {
            message: 'Supplier deleted',
            data: { id: sampleSupplier.id },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  );
