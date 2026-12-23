import { t } from 'elysia';

export const itemUnitInputSchema = t.Object({
  id: t.Optional(t.String({ format: 'uuid', description: 'Existing item unit UUID (when updating)' })),
  unitName: t.String({
    minLength: 1,
    maxLength: 64,
    description: 'Unit name (e.g. "bottle", "pcs", "pack", "box", "carton")',
    examples: ['box'],
  }),
  conversionFactor: t.Integer({
    minimum: 1,
    description: 'Number of base units contained in 1 of this unit (e.g. 1 for bottle, 12 for box)',
    examples: [12],
  }),
  barcode: t.Optional(
    t.Nullable(
      t.String({
        maxLength: 64,
        description: 'Optional unique barcode for this packaging unit',
        examples: ['8851000000991'],
      }),
    ),
  ),
  costPrice: t.Number({
    minimum: 0,
    description: 'Purchase cost for 1 of this unit in USD',
    examples: [22.0],
  }),
  sellingPrice: t.Number({
    minimum: 0,
    description: 'Selling price for 1 of this unit in USD',
    examples: [28.0],
  }),
  isBaseUnit: t.Optional(
    t.Boolean({
      description: 'Marks this unit as the base inventory unit (conversionFactor must be 1)',
      examples: [false],
    }),
  ),
  isDefaultSale: t.Optional(
    t.Boolean({
      description: 'Default unit selected on the POS sales register',
      examples: [false],
    }),
  ),
  isDefaultReceive: t.Optional(
    t.Boolean({
      description: 'Default unit selected on stock receiving',
      examples: [true],
    }),
  ),
});

export const createItemUnitSchema = t.Omit(itemUnitInputSchema, ['id']);
export const updateItemUnitSchema = t.Partial(createItemUnitSchema);

export const createItemSchema = t.Object({
  name: t.String({
    minLength: 1,
    maxLength: 255,
    description: 'Item name (supports Khmer & English UTF-8)',
    examples: ['សេរ៉ូមវីតាមីន C (Vitamin C Serum 30ml)'],
  }),
  upc: t.Optional(
    t.Nullable(
      t.String({
        maxLength: 64,
        description: 'Unique UPC/EAN/ISBN barcode for the base unit (optional)',
        examples: ['885100000099'],
      }),
    ),
  ),
  categoryFullPath: t.String({
    minLength: 1,
    maxLength: 255,
    description: 'Category path (e.g. "skincare", "Beverages", "បញ្ចុះតម្លៃ")',
    examples: ['skincare'],
  }),
  baseUnit: t.Optional(
    t.String({
      minLength: 1,
      maxLength: 64,
      description: 'Smallest base inventory unit name (default: "pcs", e.g. "bottle", "can")',
      examples: ['bottle'],
    }),
  ),
  costPrice: t.Optional(
    t.Number({ minimum: 0, description: 'Base unit cost price in USD', examples: [12.5] }),
  ),
  sellingPrice: t.Optional(
    t.Number({ minimum: 0, description: 'Base unit selling price in USD', examples: [22.0] }),
  ),
  quantity: t.Optional(
    t.Nullable(
      t.Integer({
        minimum: 0,
        description: 'Stock quantity in base units (null represents "Not set" / untracked stock)',
        examples: [45],
      }),
    ),
  ),
  lowStockThreshold: t.Optional(
    t.Integer({
      minimum: 0,
      description: 'Low-stock warning threshold in base units (default: 5)',
      examples: [5],
    }),
  ),
  imageUrl: t.Optional(
    t.Nullable(t.String({ maxLength: 1000, description: 'Optional product image URL' })),
  ),
  isKit: t.Optional(
    t.Boolean({
      description: 'Whether this item is a bundled kit (counted in totalItemKits KPI)',
      examples: [false],
    }),
  ),
  needsReview: t.Optional(
    t.Boolean({
      description: 'Flags OCR-imported or incomplete items for manual review before selling',
      examples: [false],
    }),
  ),
  notes: t.Optional(
    t.Nullable(
      t.String({
        maxLength: 1000,
        description: 'Optional internal notes (e.g. OCR annotations or supplier remarks)',
      }),
    ),
  ),
  units: t.Optional(
    t.Array(itemUnitInputSchema, {
      description:
        'Dynamic packaging units for this item (e.g. bottle=1, pack=6, box=12). Base unit is auto-created if omitted.',
    }),
  ),
});

export const updateItemSchema = t.Partial(createItemSchema);

export const listItemsQuerySchema = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1, description: 'Page number (default: 1)', examples: [1] })),
  limit: t.Optional(
    t.Numeric({ minimum: 1, maximum: 100, description: 'Items per page (default: 9)', examples: [9] }),
  ),
  search: t.Optional(t.String({ maxLength: 200, description: 'Search keyword' })),
  field: t.Optional(
    t.Union(
      [t.Literal('all'), t.Literal('name'), t.Literal('upc'), t.Literal('category')],
      { description: 'Search field scope (default: all)', examples: ['all'] },
    ),
  ),
  category: t.Optional(
    t.String({ maxLength: 255, description: 'Filter by exact categoryFullPath' }),
  ),
  stockStatus: t.Optional(
    t.Union(
      [
        t.Literal('all'),
        t.Literal('in_stock'),
        t.Literal('low_stock'),
        t.Literal('out_of_stock'),
        t.Literal('untracked'),
      ],
      { description: 'Filter by stock status (default: all)', examples: ['out_of_stock'] },
    ),
  ),
  needsReview: t.Optional(
    t.Union([t.Literal('true'), t.Literal('false'), t.Boolean()], {
      description: 'Filter items flagged for review (true/false)',
    }),
  ),
});

export const itemIdParamSchema = t.Object({
  id: t.String({ format: 'uuid', description: 'Item UUID' }),
});

export const itemUnitIdParamSchema = t.Object({
  id: t.String({ format: 'uuid', description: 'Item UUID' }),
  unitId: t.String({ format: 'uuid', description: 'Item unit UUID' }),
});

export const itemUpcParamSchema = t.Object({
  upc: t.String({
    minLength: 1,
    maxLength: 64,
    description: 'Exact UPC / EAN-13 / barcode value scanned from product or packaging unit',
    examples: ['885100000001'],
  }),
});

export const bulkDeleteItemsSchema = t.Object({
  ids: t.Array(t.String({ format: 'uuid' }), {
    minItems: 1,
    description: 'Array of item UUIDs to delete',
  }),
});

export const bulkImportItemRowSchema = t.Object({
  sourceNo: t.Optional(t.Nullable(t.String({ maxLength: 32 }))),
  matchedItemId: t.Optional(
    t.Nullable(
      t.String({
        format: 'uuid',
        description: 'Optional explicitly linked existing Item UUID (from match-import review)',
      }),
    ),
  ),
  supplierSku: t.Optional(t.Nullable(t.String({ maxLength: 128 }))),
  supplierItemName: t.Optional(t.Nullable(t.String({ maxLength: 255 }))),
  name: t.String({ minLength: 1, maxLength: 255 }),
  upc: t.Optional(t.Nullable(t.String({ maxLength: 64 }))),
  categoryFullPath: t.Optional(t.String({ minLength: 1, maxLength: 255 })),
  baseUnit: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
  costPrice: t.Optional(t.Number({ minimum: 0 })),
  sellingPrice: t.Optional(t.Number({ minimum: 0 })),
  quantity: t.Optional(t.Nullable(t.Integer({ minimum: 0 }))),
  lowStockThreshold: t.Optional(t.Integer({ minimum: 0 })),
  needsReview: t.Optional(t.Boolean()),
  notes: t.Optional(t.Nullable(t.String({ maxLength: 1000 }))),
});

export const bulkImportItemsSchema = t.Object({
  supplierId: t.Optional(
    t.Nullable(
      t.String({
        format: 'uuid',
        description: 'Optional supplier UUID to save learned supplier-to-item aliases',
      }),
    ),
  ),
  mode: t.Optional(
    t.Union([t.Literal('create_only'), t.Literal('upsert_by_upc'), t.Literal('upsert_by_name')], {
      description: 'Duplicate handling strategy (default: create_only)',
    }),
  ),
  stockMode: t.Optional(
    t.Union([t.Literal('add_stock'), t.Literal('replace_stock'), t.Literal('keep_stock')], {
      description: 'How to update stock on matched existing items (default: add_stock)',
    }),
  ),
  autoGenerateUpc: t.Optional(
    t.Boolean({
      description: 'Automatically generate unique in-store EAN-13 UPCs for rows without one',
    }),
  ),
  defaultCategory: t.Optional(
    t.String({
      minLength: 1,
      maxLength: 255,
      description: 'Fallback category when a row omits categoryFullPath',
    }),
  ),
  defaultBaseUnit: t.Optional(
    t.String({
      minLength: 1,
      maxLength: 64,
      description: 'Fallback base unit when a row omits baseUnit',
    }),
  ),
  items: t.Array(bulkImportItemRowSchema, {
    minItems: 1,
    maxItems: 500,
    description: 'Rows to import (up to 500 per request)',
  }),
});

export const matchImportItemsSchema = t.Object({
  supplierId: t.Optional(
    t.Nullable(
      t.String({
        format: 'uuid',
        description: 'Optional supplier UUID to prioritize learned supplier_item_codes aliases',
      }),
    ),
  ),
  rows: t.Array(
    t.Object({
      rowKey: t.String({ minLength: 1, maxLength: 120 }),
      upc: t.Optional(t.Nullable(t.String({ maxLength: 128 }))),
      name: t.String({ minLength: 1, maxLength: 255 }),
      costPrice: t.Optional(t.Number({ minimum: 0 })),
    }),
    { minItems: 1, maxItems: 500 },
  ),
});
