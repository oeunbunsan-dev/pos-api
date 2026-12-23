import { Elysia } from 'elysia';
import { authPlugin, requireAuth, requireRole } from '@/common/plugins/auth.plugin';
import { ok, paginated } from '@/common/utils/response';
import {
  cancelOrderSchema,
  createOrderSchema,
  listOrdersQuerySchema,
  orderIdParamSchema,
} from './orders.schema';
import { ordersService } from './orders.service';

export const ordersController = new Elysia({
  prefix: '/orders',
  tags: ['Orders'],
})
  .use(authPlugin)
  .post(
    '/',
    async ({ body, currentUser, set }) => {
      const cashier = requireAuth(currentUser);
      const order = await ordersService.create({
        ...body,
        cashierId: cashier.sub,
      });
      set.status = 201;
      return ok(order, 'Order completed');
    },
    {
      body: createOrderSchema,
      detail: { summary: 'Create a POS sale/order with atomic stock deduction' },
    },
  )
  .get(
    '/',
    async ({ query, currentUser }) => {
      requireAuth(currentUser);
      const { items, meta } = await ordersService.list(query);
      return paginated(items, meta);
    },
    {
      query: listOrdersQuerySchema,
      detail: { summary: 'List orders with filters and pagination' },
    },
  )
  .get(
    '/:id',
    async ({ params, currentUser }) => {
      requireAuth(currentUser);
      const order = await ordersService.getById(params.id);
      return ok(order);
    },
    {
      params: orderIdParamSchema,
      detail: { summary: 'Get order receipt details by ID' },
    },
  )
  .post(
    '/:id/cancel',
    async ({ params, body, currentUser }) => {
      const user = requireRole(currentUser, ['ADMIN', 'MANAGER']);
      const order = await ordersService.cancel({
        orderId: params.id,
        userId: user.sub,
        status: body.status,
        reason: body.reason,
      });
      return ok(order, `Order ${body.status.toLowerCase()} and stock restored`);
    },
    {
      params: orderIdParamSchema,
      body: cancelOrderSchema,
      detail: { summary: 'Void or refund a completed order (Admin/Manager)' },
    },
  );
