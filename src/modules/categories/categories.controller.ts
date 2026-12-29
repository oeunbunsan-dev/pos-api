import { Elysia } from 'elysia';
import { authPlugin, requireDynamicPermission } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import { auditLogsService, buildAuditContext } from '@/modules/audit-logs/audit-logs.service';
import {
  categoryIdParamSchema,
  createCategorySchema,
  updateCategorySchema,
} from './categories.schema';
import { categoriesService } from './categories.service';

const sampleCategory = {
  id: '550e8400-e29b-41d4-a716-446655440020',
  name: 'skincare',
  description: 'Skincare & facial care products',
  isActive: true,
  createdAt: '2026-12-04T09:00:00.000Z',
  updatedAt: '2026-12-04T09:00:00.000Z',
};

export const categoriesController = new Elysia({
  prefix: '/categories',
  tags: ['Items'],
})
  .use(authPlugin)
  .get(
    '/',
    async ({ currentUser }) => {
      await requireDynamicPermission(currentUser, 'items', 'view');
      const data = await categoriesService.list();
      return { data };
    },
    {
      detail: {
        summary: 'List all item categories',
        responses: {
          200: jsonResponse('Category list', { data: [sampleCategory] }),
          401: errorResponses[401],
        },
      },
    },
  )
  .get(
    '/:id',
    async ({ params, currentUser }) => {
      await requireDynamicPermission(currentUser, 'items', 'view');
      const data = await categoriesService.getById(params.id);
      return { data };
    },
    {
      params: categoryIdParamSchema,
      detail: {
        summary: 'Get category by ID',
        responses: {
          200: jsonResponse('Category record', { data: sampleCategory }),
          401: errorResponses[401],
          404: errorResponses[404],
        },
      },
    },
  )
  .post(
    '/',
    async ({ body, currentUser, request, set }) => {
      const actor = await requireDynamicPermission(currentUser, 'items', 'create');
      const data = await categoriesService.create(body);
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'category.create',
        entityType: 'category',
        entityId: data.id,
        summary: `Created category "${data.name}"`,
        after: { name: data.name, description: data.description, isActive: data.isActive },
      });
      set.status = 201;
      return { message: 'Category created', data };
    },
    {
      body: createCategorySchema,
      detail: {
        summary: 'Create a new category',
        description: 'Requires `items` permission or `admin` role.',
        responses: {
          201: jsonResponse('Category created', {
            message: 'Category created',
            data: sampleCategory,
          }),
          401: errorResponses[401],
          403: errorResponses[403],
          409: errorResponses[409],
        },
      },
    },
  )
  .patch(
    '/:id',
    async ({ params, body, currentUser, request }) => {
      const actor = await requireDynamicPermission(currentUser, 'items', 'edit');
      const before = await categoriesService.getById(params.id);
      const data = await categoriesService.update(params.id, body);
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'category.update',
        entityType: 'category',
        entityId: data.id,
        summary: `Updated category "${data.name}"`,
        before: { name: before.name, description: before.description, isActive: before.isActive },
        after: { name: data.name, description: data.description, isActive: data.isActive },
      });
      return { message: 'Category updated', data };
    },
    {
      params: categoryIdParamSchema,
      body: updateCategorySchema,
      detail: {
        summary: 'Update category',
        description: 'Requires `items` permission or `admin` role.',
        responses: {
          200: jsonResponse('Category updated', {
            message: 'Category updated',
            data: sampleCategory,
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
    async ({ params, currentUser, request }) => {
      const actor = await requireDynamicPermission(currentUser, 'items', 'delete');
      const deleted = await categoriesService.remove(params.id);
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'category.delete',
        entityType: 'category',
        entityId: deleted.id,
        summary: `Deleted category "${deleted.name}"`,
        before: { name: deleted.name, description: deleted.description, isActive: deleted.isActive },
      });
      return { message: 'Category deleted', data: { id: params.id } };
    },
    {
      params: categoryIdParamSchema,
      detail: {
        summary: 'Delete category',
        description: 'Requires `items` permission or `admin` role.',
        responses: {
          200: jsonResponse('Category deleted', {
            message: 'Category deleted',
            data: { id: sampleCategory.id },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  );
