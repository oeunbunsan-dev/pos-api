import { Elysia } from 'elysia';
import { authPlugin, requireAuth, requireRole } from '@/common/plugins/auth.plugin';
import { ok, paginated } from '@/common/utils/response';
import { adjustStockSchema, listMovementsQuerySchema } from './inventory.schema';
import { inventoryService } from './inventory.service';

export const inventoryController = new Elysia({
  prefix: '/inventory',
  tags: ['Inventory'],
})
  .use(authPlugin)
  .post(
    '/adjust',
    async ({ body, currentUser, set }) => {
      const user = requireRole(currentUser, ['ADMIN', 'MANAGER']);
      const result = await inventoryService.adjustStock({
        ...body,
        userId: user.sub,
      });
      set.status = 201;
      return ok(result, 'Inventory updated');
    },
    {
      body: adjustStockSchema,
      detail: { summary: 'Restock or adjust product inventory (Admin/Manager)' },
    },
  )
  .get(
    '/movements',
    async ({ query, currentUser }) => {
      requireRole(currentUser, ['ADMIN', 'MANAGER']);
      const { items, meta } = await inventoryService.listMovements(query);
      return paginated(items, meta);
    },
    {
      query: listMovementsQuerySchema,
      detail: { summary: 'List inventory movement audit log (Admin/Manager)' },
    },
  )
  .get(
    '/low-stock',
    async ({ currentUser }) => {
      requireAuth(currentUser);
      const items = await inventoryService.getLowStockProducts();
      return ok(items);
    },
    {
      detail: { summary: 'List products at or below their low-stock threshold' },
    },
  );
