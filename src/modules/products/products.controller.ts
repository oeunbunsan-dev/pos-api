import { Elysia } from 'elysia';
import { authPlugin, requireAuth, requireRole } from '@/common/plugins/auth.plugin';
import { ok, paginated } from '@/common/utils/response';
import {
  barcodeParamSchema,
  createProductSchema,
  listProductsQuerySchema,
  productIdParamSchema,
  updateProductSchema,
} from './products.schema';
import { productsService } from './products.service';

export const productsController = new Elysia({
  prefix: '/products',
  tags: ['Products'],
})
  .use(authPlugin)
  .get(
    '/',
    async ({ query, currentUser }) => {
      requireAuth(currentUser);
      const { items, meta } = await productsService.list(query);
      return paginated(items, meta);
    },
    {
      query: listProductsQuerySchema,
      detail: { summary: 'List products with search, filter, and pagination' },
    },
  )
  .get(
    '/barcode/:barcode',
    async ({ params, currentUser }) => {
      requireAuth(currentUser);
      const product = await productsService.getByBarcode(params.barcode);
      return ok(product);
    },
    {
      params: barcodeParamSchema,
      detail: { summary: 'Lookup product by barcode (POS scanner)' },
    },
  )
  .get(
    '/:id',
    async ({ params, currentUser }) => {
      requireAuth(currentUser);
      const product = await productsService.getById(params.id);
      return ok(product);
    },
    {
      params: productIdParamSchema,
      detail: { summary: 'Get product by ID' },
    },
  )
  .post(
    '/',
    async ({ body, currentUser, set }) => {
      requireRole(currentUser, ['ADMIN', 'MANAGER']);
      const product = await productsService.create(body);
      set.status = 201;
      return ok(product, 'Product created');
    },
    {
      body: createProductSchema,
      detail: { summary: 'Create a new product (Admin/Manager)' },
    },
  )
  .patch(
    '/:id',
    async ({ params, body, currentUser }) => {
      requireRole(currentUser, ['ADMIN', 'MANAGER']);
      const product = await productsService.update(params.id, body);
      return ok(product, 'Product updated');
    },
    {
      params: productIdParamSchema,
      body: updateProductSchema,
      detail: { summary: 'Update a product (Admin/Manager)' },
    },
  )
  .delete(
    '/:id',
    async ({ params, currentUser }) => {
      requireRole(currentUser, ['ADMIN']);
      await productsService.remove(params.id);
      return ok({ id: params.id }, 'Product deleted');
    },
    {
      params: productIdParamSchema,
      detail: { summary: 'Delete a product (Admin)' },
    },
  );
