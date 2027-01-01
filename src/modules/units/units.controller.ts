import { Elysia } from 'elysia';
import { authPlugin, requireDynamicPermission } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import {
  createUnitPresetSchema,
  createUnitSchema,
  listUnitPresetsQuerySchema,
  listUnitsQuerySchema,
  unitIdParamSchema,
  updateUnitPresetSchema,
  updateUnitSchema,
} from './units.schema';
import { unitsService } from './units.service';

const sampleUnit = {
  id: '550e8400-e29b-41d4-a716-446655440030',
  name: 'កេស',
  shortName: 'កេស',
  description: 'Full case (12 pcs)',
  defaultConversionFactor: 12,
  isActive: true,
  createdAt: '2026-12-16T09:00:00.000Z',
  updatedAt: '2026-12-16T09:00:00.000Z',
};

const samplePreset = {
  id: '550e8400-e29b-41d4-a716-446655440031',
  name: 'Engine Oil — 1 Case = 24 Cans',
  categoryName: 'Engine Oil',
  brandName: 'TOPO',
  baseUnit: 'can',
  description: 'Standard engine oil brand packed 24 cans per case',
  units: [{ unitName: 'កេស', conversionFactor: 24, isDefaultReceive: true }],
  createdAt: '2026-12-16T09:00:00.000Z',
  updatedAt: '2026-12-16T09:00:00.000Z',
};

export const unitsController = new Elysia({
  prefix: '/units',
  tags: ['Items'],
})
  .use(authPlugin)
  .get(
    '/',
    async ({ currentUser, query }) => {
      await requireDynamicPermission(currentUser, 'items', 'view');
      const data = await unitsService.listUnits({
        search: query.search,
        activeOnly: query.activeOnly === true || query.activeOnly === 'true',
      });
      return { data };
    },
    {
      query: listUnitsQuerySchema,
      detail: {
        summary: 'List all master units (optionally filtered by search or active status)',
        responses: {
          200: jsonResponse('Unit list', { data: [sampleUnit] }),
          401: errorResponses[401],
        },
      },
    },
  )
  .post(
    '/',
    async ({ body, currentUser, set }) => {
      await requireDynamicPermission(currentUser, 'items', 'create');
      const data = await unitsService.createUnit(body);
      set.status = 201;
      return { message: 'Unit created', data };
    },
    {
      body: createUnitSchema,
      detail: {
        summary: 'Create a master unit',
        responses: {
          201: jsonResponse('Unit created', { message: 'Unit created', data: sampleUnit }),
          401: errorResponses[401],
          403: errorResponses[403],
          409: errorResponses[409],
        },
      },
    },
  )
  .get(
    '/presets',
    async ({ currentUser, query }) => {
      await requireDynamicPermission(currentUser, 'items', 'view');
      const data = await unitsService.listPresets({
        category: query.category,
        brand: query.brand,
      });
      return { data };
    },
    {
      query: listUnitPresetsQuerySchema,
      detail: {
        summary: 'List all shared unit conversion presets (optionally filtered by category or brand)',
        responses: {
          200: jsonResponse('Preset list', { data: [samplePreset] }),
          401: errorResponses[401],
        },
      },
    },
  )
  .post(
    '/presets',
    async ({ body, currentUser, set }) => {
      await requireDynamicPermission(currentUser, 'items', 'create');
      const data = await unitsService.createPreset(body);
      set.status = 201;
      return { message: 'Unit preset created', data };
    },
    {
      body: createUnitPresetSchema,
      detail: {
        summary: 'Create a shared unit conversion preset',
        responses: {
          201: jsonResponse('Preset created', {
            message: 'Unit preset created',
            data: samplePreset,
          }),
          401: errorResponses[401],
          403: errorResponses[403],
          409: errorResponses[409],
        },
      },
    },
  )
  .patch(
    '/presets/:id',
    async ({ params, body, currentUser }) => {
      await requireDynamicPermission(currentUser, 'items', 'edit');
      const data = await unitsService.updatePreset(params.id, body);
      return { message: 'Unit preset updated', data };
    },
    {
      params: unitIdParamSchema,
      body: updateUnitPresetSchema,
      detail: {
        summary: 'Update a shared unit conversion preset',
        responses: {
          200: jsonResponse('Preset updated', {
            message: 'Unit preset updated',
            data: samplePreset,
          }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  )
  .delete(
    '/presets/:id',
    async ({ params, currentUser }) => {
      await requireDynamicPermission(currentUser, 'items', 'delete');
      await unitsService.removePreset(params.id);
      return { message: 'Unit preset deleted', data: { id: params.id } };
    },
    {
      params: unitIdParamSchema,
      detail: {
        summary: 'Delete a shared unit conversion preset',
        responses: {
          200: jsonResponse('Preset deleted', {
            message: 'Unit preset deleted',
            data: { id: samplePreset.id },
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
    async ({ params, body, currentUser }) => {
      await requireDynamicPermission(currentUser, 'items', 'edit');
      const data = await unitsService.updateUnit(params.id, body);
      return { message: 'Unit updated', data };
    },
    {
      params: unitIdParamSchema,
      body: updateUnitSchema,
      detail: {
        summary: 'Update a master unit',
        responses: {
          200: jsonResponse('Unit updated', { message: 'Unit updated', data: sampleUnit }),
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
      await requireDynamicPermission(currentUser, 'items', 'delete');
      await unitsService.removeUnit(params.id);
      return { message: 'Unit deleted', data: { id: params.id } };
    },
    {
      params: unitIdParamSchema,
      detail: {
        summary: 'Delete a master unit',
        responses: {
          200: jsonResponse('Unit deleted', {
            message: 'Unit deleted',
            data: { id: sampleUnit.id },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  );
