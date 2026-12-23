import { Elysia } from 'elysia';
import { authPlugin, requireDynamicPermission } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import { auditLogsService, buildAuditContext } from '@/modules/audit-logs/audit-logs.service';
import {
  bulkDeleteItemsSchema,
  bulkImportItemsSchema,
  createItemSchema,
  createItemUnitSchema,
  itemIdParamSchema,
  itemUnitIdParamSchema,
  itemUpcParamSchema,
  listItemsQuerySchema,
  matchImportItemsSchema,
  updateItemSchema,
  updateItemUnitSchema,
} from './items.schema';
import { itemsService } from './items.service';

const sampleUnit = {
  id: '550e8400-e29b-41d4-a716-446655440011',
  itemId: '550e8400-e29b-41d4-a716-446655440010',
  unitName: 'bottle',
  conversionFactor: 1,
  barcode: '885100000001',
  costPrice: 12.5,
  sellingPrice: 22.0,
  isBaseUnit: true,
  isDefaultSale: true,
  isDefaultReceive: false,
  createdAt: '2026-12-04T09:00:00.000Z',
  updatedAt: '2026-12-04T09:00:00.000Z',
};

const sampleItem = {
  id: '550e8400-e29b-41d4-a716-446655440010',
  name: 'សេរ៉ូមវីតាមីន C (Vitamin C Serum 30ml)',
  upc: '885100000001',
  categoryFullPath: 'skincare',
  baseUnit: 'bottle',
  costPrice: 12.5,
  sellingPrice: 22.0,
  quantity: 45,
  imageUrl: null,
  isKit: false,
  units: [
    sampleUnit,
    {
      ...sampleUnit,
      id: '550e8400-e29b-41d4-a716-446655440012',
      unitName: 'box',
      conversionFactor: 12,
      barcode: '8851000000011',
      costPrice: 144.0,
      sellingPrice: 240.0,
      isBaseUnit: false,
      isDefaultSale: false,
      isDefaultReceive: true,
    },
  ],
  createdAt: '2026-12-04T09:00:00.000Z',
  updatedAt: '2026-12-04T09:00:00.000Z',
};

export const itemsController = new Elysia({
  prefix: '/items',
  tags: ['Items'],
})
  .use(authPlugin)
  .get(
    '/',
    async ({ query, currentUser }) => {
      await requireDynamicPermission(currentUser, 'items', 'view');
      const { items, meta } = await itemsService.list(query);
      return { data: items, meta };
    },
    {
      query: listItemsQuerySchema,
      detail: {
        summary: 'List items with search, field filter, category filter, and pagination',
        responses: {
          200: jsonResponse('Paginated item list', {
            data: [sampleItem],
            meta: { total: 38, page: 1, limit: 9, totalPages: 5 },
          }),
          401: errorResponses[401],
        },
      },
    },
  )
  .get(
    '/upc/:upc',
    async ({ params, currentUser }) => {
      await requireDynamicPermission(currentUser, 'items', 'view');
      const item = await itemsService.getByUpc(params.upc);
      return { data: item };
    },
    {
      params: itemUpcParamSchema,
      detail: {
        summary: 'Lookup item by exact UPC / barcode (POS scanner)',
        description:
          'Fast exact-match lookup on the indexed `upc` column for USB/Bluetooth handheld or camera barcode scanners.',
        responses: {
          200: jsonResponse('Matched item', { data: sampleItem }),
          401: errorResponses[401],
          404: errorResponses[404],
        },
      },
    },
  )
  .post(
    '/generate-upc',
    async ({ currentUser }) => {
      await requireDynamicPermission(currentUser, 'items', 'create');
      const generated = await itemsService.generateUniqueUpc();
      return { data: generated };
    },
    {
      detail: {
        summary: 'Generate a unique in-store EAN-13 barcode',
        description:
          'Generates a valid GS1 in-store (`20...`) EAN-13 barcode with Mod-10 check digit guaranteed not to collide with existing items. Requires `items` permission or `admin` role.',
        responses: {
          200: jsonResponse('Generated EAN-13 barcode', {
            data: { upc: '2048192038472', format: 'EAN-13' },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .get(
    '/:id',
    async ({ params, currentUser }) => {
      await requireDynamicPermission(currentUser, 'items', 'view');
      const item = await itemsService.getById(params.id);
      return { data: item };
    },
    {
      params: itemIdParamSchema,
      detail: {
        summary: 'Get item by ID',
        responses: {
          200: jsonResponse('Item record', { data: sampleItem }),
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
      const item = await itemsService.create(body);
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'item.create',
        entityType: 'item',
        entityId: item.id,
        summary: `Created item "${item.name}" ($${item.sellingPrice.toFixed(2)})`,
        after: {
          name: item.name,
          upc: item.upc,
          costPrice: item.costPrice,
          sellingPrice: item.sellingPrice,
          quantity: item.quantity,
        },
      });
      set.status = 201;
      return { message: 'Item created', data: item };
    },
    {
      body: createItemSchema,
      detail: {
        summary: 'Create a new item',
        description: 'Requires `items` permission or `admin` role.',
        responses: {
          201: jsonResponse('Item created', { message: 'Item created', data: sampleItem }),
          401: errorResponses[401],
          403: errorResponses[403],
          409: errorResponses[409],
        },
      },
    },
  )
  .post(
    '/match-import',
    async ({ body, currentUser }) => {
      await requireDynamicPermission(currentUser, 'items', 'view');
      const result = await itemsService.matchImport(body);
      return { data: result };
    },
    {
      body: matchImportItemsSchema,
      detail: {
        summary: 'Match imported CSV/Excel rows against the full catalog and supplier aliases',
        description:
          '3-step matching: (1) learned supplier_item_codes alias, (2) exact UPC/SKU/barcode, (3) exact normalized name, (4) fuzzy/part-code similarity suggestions with cost diff.',
        responses: {
          200: jsonResponse('Match results', {
            data: { matches: [] },
          }),
          401: errorResponses[401],
        },
      },
    },
  )
  .post(
    '/bulk-import',
    async ({ body, currentUser, request }) => {
      const actor = await requireDynamicPermission(currentUser, 'items', 'create');
      const result = await itemsService.bulkImport(body);
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'item.bulk_import',
        entityType: 'item',
        summary: `Bulk imported ${result.summary.created} created, ${result.summary.updated} updated, ${result.summary.failed} failed (of ${result.summary.total})`,
        after: result.summary,
      });
      return { message: 'Bulk import completed', data: result };
    },
    {
      body: bulkImportItemsSchema,
      detail: {
        summary: 'Bulk import items from CSV/invoice review table',
        description:
          'Creates or upserts up to 500 items in a single request with optional server-side EAN-13 UPC generation, default category/base unit, and per-row error reporting.',
        responses: {
          200: jsonResponse('Bulk import result', {
            message: 'Bulk import completed',
            data: {
              summary: { total: 2, created: 2, updated: 0, skipped: 0, failed: 0 },
              results: [],
            },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .post(
    '/bulk-delete',
    async ({ body, currentUser, request }) => {
      const actor = await requireDynamicPermission(currentUser, 'items', 'delete');
      const result = await itemsService.bulkRemove(body.ids);
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'item.bulk_delete',
        entityType: 'item',
        summary: `Bulk deleted ${result.deletedCount} item(s)`,
        before: { ids: result.ids },
      });
      return { message: 'Items deleted', data: result };
    },
    {
      body: bulkDeleteItemsSchema,
      detail: {
        summary: 'Bulk delete items by IDs',
        description: 'Requires `items` permission or `admin` role.',
        responses: {
          200: jsonResponse('Items deleted', {
            message: 'Items deleted',
            data: { deletedCount: 2, ids: [sampleItem.id] },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .post(
    '/:id/duplicate',
    async ({ params, currentUser, set }) => {
      await requireDynamicPermission(currentUser, 'items', 'create');
      const item = await itemsService.duplicate(params.id);
      set.status = 201;
      return { message: 'Item duplicated', data: item };
    },
    {
      params: itemIdParamSchema,
      detail: {
        summary: 'Duplicate an item with "(Copy)" suffix and cleared UPC',
        description: 'Requires `items` permission or `admin` role.',
        responses: {
          201: jsonResponse('Item duplicated', {
            message: 'Item duplicated',
            data: { ...sampleItem, name: `${sampleItem.name} (Copy)`, upc: null },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  )
  .patch(
    '/:id',
    async ({ params, body, currentUser, request }) => {
      const actor = await requireDynamicPermission(currentUser, 'items', 'edit');
      const before = await itemsService.getById(params.id);
      const item = await itemsService.update(params.id, body);
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'item.update',
        entityType: 'item',
        entityId: item.id,
        summary: `Updated item "${item.name}"`,
        before: {
          name: before.name,
          upc: before.upc,
          costPrice: before.costPrice,
          sellingPrice: before.sellingPrice,
          quantity: before.quantity,
        },
        after: {
          name: item.name,
          upc: item.upc,
          costPrice: item.costPrice,
          sellingPrice: item.sellingPrice,
          quantity: item.quantity,
        },
      });
      return { message: 'Item updated', data: item };
    },
    {
      params: itemIdParamSchema,
      body: updateItemSchema,
      detail: {
        summary: 'Update an item',
        description: 'Requires `items` permission or `admin` role.',
        responses: {
          200: jsonResponse('Item updated', { message: 'Item updated', data: sampleItem }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
          409: errorResponses[409],
        },
      },
    },
  )
  .post(
    '/:id/units',
    async ({ params, body, currentUser, set }) => {
      await requireDynamicPermission(currentUser, 'items', 'edit');
      const unit = await itemsService.addUnit(params.id, body);
      set.status = 201;
      return { message: 'Item unit created', data: unit };
    },
    {
      params: itemIdParamSchema,
      body: createItemUnitSchema,
      detail: {
        summary: 'Add a dynamic packaging unit to an item (e.g. box of 12)',
        description: 'Requires `items` edit permission or `admin` role.',
        responses: {
          201: jsonResponse('Item unit created', { message: 'Item unit created', data: sampleUnit }),
          400: errorResponses[400],
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
          409: errorResponses[409],
        },
      },
    },
  )
  .patch(
    '/:id/units/:unitId',
    async ({ params, body, currentUser }) => {
      await requireDynamicPermission(currentUser, 'items', 'edit');
      const unit = await itemsService.updateUnit(params.id, params.unitId, body);
      return { message: 'Item unit updated', data: unit };
    },
    {
      params: itemUnitIdParamSchema,
      body: updateItemUnitSchema,
      detail: {
        summary: 'Update a packaging unit on an item',
        description: 'Requires `items` edit permission or `admin` role.',
        responses: {
          200: jsonResponse('Item unit updated', { message: 'Item unit updated', data: sampleUnit }),
          400: errorResponses[400],
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
          409: errorResponses[409],
        },
      },
    },
  )
  .delete(
    '/:id/units/:unitId',
    async ({ params, currentUser }) => {
      await requireDynamicPermission(currentUser, 'items', 'edit');
      const result = await itemsService.removeUnit(params.id, params.unitId);
      return { message: 'Item unit deleted', data: result };
    },
    {
      params: itemUnitIdParamSchema,
      detail: {
        summary: 'Delete a non-base packaging unit from an item',
        description: 'Requires `items` edit permission or `admin` role.',
        responses: {
          200: jsonResponse('Item unit deleted', {
            message: 'Item unit deleted',
            data: { id: sampleUnit.id, itemId: sampleItem.id },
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
    async ({ params, currentUser, request }) => {
      const actor = await requireDynamicPermission(currentUser, 'items', 'delete');
      const before = await itemsService.getById(params.id);
      await itemsService.remove(params.id);
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'item.delete',
        entityType: 'item',
        entityId: params.id,
        summary: `Deleted item "${before.name}"`,
        before: {
          name: before.name,
          upc: before.upc,
          costPrice: before.costPrice,
          sellingPrice: before.sellingPrice,
          quantity: before.quantity,
        },
      });
      return { message: 'Item deleted', data: { id: params.id } };
    },
    {
      params: itemIdParamSchema,
      detail: {
        summary: 'Delete an item',
        description: 'Requires `items` permission or `admin` role.',
        responses: {
          200: jsonResponse('Item deleted', {
            message: 'Item deleted',
            data: { id: sampleItem.id },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  );
