import { and, count, desc, eq, ilike, or, type SQL } from 'drizzle-orm';
import { NotFoundError } from '@/common/errors/app-error';
import { parsePagination } from '@/common/utils/response';
import { db } from '@/db';
import { products } from '@/db/schema';

export interface ProductListFilters {
  page?: number;
  limit?: number;
  search?: string;
  categoryId?: string;
  isActive?: 'true' | 'false';
}

export const productsService = {
  async list(filters: ProductListFilters) {
    const { page, limit, offset } = parsePagination(filters.page, filters.limit);
    const conditions: SQL[] = [];

    if (filters.categoryId) {
      conditions.push(eq(products.categoryId, filters.categoryId));
    }

    if (filters.isActive !== undefined) {
      conditions.push(eq(products.isActive, filters.isActive === 'true'));
    }

    if (filters.search?.trim()) {
      const pattern = `%${filters.search.trim()}%`;
      conditions.push(
        or(
          ilike(products.name, pattern),
          ilike(products.sku, pattern),
          ilike(products.barcode, pattern),
        )!,
      );
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [items, [{ total }]] = await Promise.all([
      db.query.products.findMany({
        where,
        with: { category: true },
        orderBy: [desc(products.createdAt)],
        limit,
        offset,
      }),
      db.select({ total: count() }).from(products).where(where),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async getById(id: string) {
    const product = await db.query.products.findFirst({
      where: eq(products.id, id),
      with: { category: true },
    });
    if (!product) {
      throw new NotFoundError('Product not found');
    }
    return product;
  },

  async getByBarcode(barcode: string) {
    const product = await db.query.products.findFirst({
      where: eq(products.barcode, barcode.trim()),
      with: { category: true },
    });
    if (!product) {
      throw new NotFoundError('Product not found for this barcode');
    }
    return product;
  },

  async create(input: {
    categoryId?: string | null;
    name: string;
    sku: string;
    barcode?: string | null;
    description?: string | null;
    price: number;
    cost?: number;
    stockQuantity?: number;
    lowStockThreshold?: number;
    isActive?: boolean;
  }) {
    const [created] = await db
      .insert(products)
      .values({
        categoryId: input.categoryId ?? null,
        name: input.name.trim(),
        sku: input.sku.trim().toUpperCase(),
        barcode: input.barcode?.trim() || null,
        description: input.description?.trim() || null,
        price: input.price.toFixed(2),
        cost: (input.cost ?? 0).toFixed(2),
        stockQuantity: input.stockQuantity ?? 0,
        lowStockThreshold: input.lowStockThreshold ?? 5,
        isActive: input.isActive ?? true,
      })
      .returning();
    return created;
  },

  async update(
    id: string,
    input: {
      categoryId?: string | null;
      name?: string;
      sku?: string;
      barcode?: string | null;
      description?: string | null;
      price?: number;
      cost?: number;
      stockQuantity?: number;
      lowStockThreshold?: number;
      isActive?: boolean;
    },
  ) {
    const [updated] = await db
      .update(products)
      .set({
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.sku !== undefined ? { sku: input.sku.trim().toUpperCase() } : {}),
        ...(input.barcode !== undefined ? { barcode: input.barcode?.trim() || null } : {}),
        ...(input.description !== undefined
          ? { description: input.description?.trim() || null }
          : {}),
        ...(input.price !== undefined ? { price: input.price.toFixed(2) } : {}),
        ...(input.cost !== undefined ? { cost: input.cost.toFixed(2) } : {}),
        ...(input.stockQuantity !== undefined ? { stockQuantity: input.stockQuantity } : {}),
        ...(input.lowStockThreshold !== undefined
          ? { lowStockThreshold: input.lowStockThreshold }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(products.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError('Product not found');
    }
    return updated;
  },

  async remove(id: string) {
    const [deleted] = await db.delete(products).where(eq(products.id, id)).returning();
    if (!deleted) {
      throw new NotFoundError('Product not found');
    }
    return deleted;
  },
};
