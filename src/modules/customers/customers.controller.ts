import { Elysia } from 'elysia';
import { authPlugin, requireDynamicPermission } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import {
  bulkDeleteCustomersSchema,
  createCustomerSchema,
  customerIdParamSchema,
  customerPurchaseHistoryQuerySchema,
  listCustomersQuerySchema,
  recordCustomerRepaymentSchema,
  updateCustomerSchema,
} from './customers.schema';
import { customersService } from './customers.service';

const sampleCustomer = {
  id: '550e8400-e29b-41d4-a716-446655440001',
  personId: 1,
  name: 'សុខ សំណាង (Sok Samnang)',
  phoneNumber: '012 345 678',
  address1: 'St. 271, Toul Tom Poung, Chamkarmon',
  location: 'Phnom Penh',
  avatarUrl: null,
  email: null,
  loyaltyPoints: 0,
  debtBalance: 0,
  createdAt: '2026-12-04T09:00:00.000Z',
  updatedAt: '2026-12-04T09:00:00.000Z',
};

export const customersController = new Elysia({
  prefix: '/customers',
  tags: ['Customers'],
})
  .use(authPlugin)
  .get(
    '/',
    async ({ query, currentUser }) => {
      await requireDynamicPermission(currentUser, 'customers', 'view');
      const { items, meta } = await customersService.list(query);
      return { data: items, meta };
    },
    {
      query: listCustomersQuerySchema,
      detail: {
        summary: 'List customers with search, location filter, and pagination',
        responses: {
          200: jsonResponse('Paginated customer list', {
            data: [sampleCustomer],
            meta: { total: 80, page: 1, limit: 9, totalPages: 9 },
          }),
          401: errorResponses[401],
        },
      },
    },
  )
  .get(
    '/:id',
    async ({ params, currentUser }) => {
      await requireDynamicPermission(currentUser, 'customers', 'view');
      const customer = await customersService.getById(params.id);
      return { data: customer };
    },
    {
      params: customerIdParamSchema,
      detail: {
        summary: 'Get customer by ID',
        responses: {
          200: jsonResponse('Customer record', { data: sampleCustomer }),
          401: errorResponses[401],
          404: errorResponses[404],
        },
      },
    },
  )
  .post(
    '/',
    async ({ body, currentUser, set }) => {
      await requireDynamicPermission(currentUser, 'customers', 'create');
      const customer = await customersService.create(body);
      set.status = 201;
      return { message: 'Customer created', data: customer };
    },
    {
      body: createCustomerSchema,
      detail: {
        summary: 'Create a new customer',
        description: 'Requires `customers` permission or `admin` role.',
        responses: {
          201: jsonResponse('Customer created', {
            message: 'Customer created',
            data: sampleCustomer,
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
      await requireDynamicPermission(currentUser, 'customers', 'delete');
      const result = await customersService.bulkRemove(body.ids);
      return { message: 'Customers deleted', data: result };
    },
    {
      body: bulkDeleteCustomersSchema,
      detail: {
        summary: 'Bulk delete customers by IDs',
        description: 'Requires `customers` permission or `admin` role.',
        responses: {
          200: jsonResponse('Customers deleted', {
            message: 'Customers deleted',
            data: { deletedCount: 2, ids: [sampleCustomer.id] },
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
      await requireDynamicPermission(currentUser, 'customers', 'edit');
      const customer = await customersService.update(params.id, body);
      return { message: 'Customer updated', data: customer };
    },
    {
      params: customerIdParamSchema,
      body: updateCustomerSchema,
      detail: {
        summary: 'Update customer details',
        description: 'Requires `customers` permission or `admin` role.',
        responses: {
          200: jsonResponse('Customer updated', {
            message: 'Customer updated',
            data: sampleCustomer,
          }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  )
  .get(
    '/:id/purchase-history',
    async ({ params, query, currentUser }) => {
      await requireDynamicPermission(currentUser, 'customers', 'view');
      const { meta, ...payload } = await customersService.getPurchaseHistory(params.id, query);
      return { data: payload, meta };
    },
    {
      params: customerIdParamSchema,
      query: customerPurchaseHistoryQuerySchema,
      detail: {
        summary: 'Get customer purchase history with summary KPIs and itemized receipts',
        responses: {
          200: jsonResponse('Customer purchase history', {
            data: {
              customer: sampleCustomer,
              summary: {
                totalOrders: 5,
                completedOrders: 5,
                refundedOrders: 0,
                totalSpent: 120.5,
                totalPaid: 100.5,
                totalItemsBought: 14,
                lastPurchaseAt: '2026-12-04T09:00:00.000Z',
              },
              sales: [],
            },
            meta: { total: 5, page: 1, limit: 20, totalPages: 1 },
          }),
          401: errorResponses[401],
          404: errorResponses[404],
        },
      },
    },
  )
  .get(
    '/:id/debt-history',
    async ({ params, currentUser }) => {
      await requireDynamicPermission(currentUser, 'customers', 'view');
      const result = await customersService.getDebtHistory(params.id);
      return { data: result };
    },
    {
      params: customerIdParamSchema,
      detail: {
        summary: 'Get customer debt balance and ledger history',
        responses: {
          200: jsonResponse('Customer debt history', {
            data: { customer: sampleCustomer, entries: [] },
          }),
          401: errorResponses[401],
          404: errorResponses[404],
        },
      },
    },
  )
  .post(
    '/:id/repayments',
    async ({ params, body, currentUser, set }) => {
      const actor = await requireDynamicPermission(currentUser, 'customers', 'edit');
      const result = await customersService.recordRepayment(params.id, {
        amount: body.amount,
        paymentMethod: body.paymentMethod,
        note: body.note,
        employeeId: actor.sub,
      });
      set.status = 201;
      return { message: 'Repayment recorded', data: result };
    },
    {
      params: customerIdParamSchema,
      body: recordCustomerRepaymentSchema,
      detail: {
        summary: 'Record a standalone debt repayment for a customer',
        responses: {
          201: jsonResponse('Repayment recorded', {
            message: 'Repayment recorded',
            data: { customer: sampleCustomer, entry: {}, change: 0 },
          }),
          400: errorResponses[400],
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
      await requireDynamicPermission(currentUser, 'customers', 'delete');
      await customersService.remove(params.id);
      return { message: 'Customer deleted', data: { id: params.id } };
    },
    {
      params: customerIdParamSchema,
      detail: {
        summary: 'Delete a single customer',
        description: 'Requires `customers` permission or `admin` role.',
        responses: {
          200: jsonResponse('Customer deleted', {
            message: 'Customer deleted',
            data: { id: sampleCustomer.id },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  );
