import { count, desc, eq, lte } from 'drizzle-orm';
import { BadRequestError, NotFoundError } from '@/common/errors/app-error';
import { parsePagination } from '@/common/utils/response';
import { db } from '@/db';
import {
  inventoryMovements,
  type InventoryMovementType,
  products,
} from '@/db/schema';

export const inventoryService = {
  async adjustStock(input: {
    productId: string;
    userId: string;
    type: Extract<InventoryMovementType, 'RESTOCK' | 'ADJUSTMENT' | 'RETURN'>;
    quantityChange: number;
    reason?: string;
  }) {
    if (input.quantityChange === 0) {
      throw new BadRequestError('quantityChange must be non-zero');
    }

    if (input.type === 'RESTOCK' && input.quantityChange < 0) {
      throw new BadRequestError('RESTOCK quantityChange must be positive');
    }

    return db.transaction(async (tx) => {
      const [product] = await tx
        .select()
        .from(products)
        .where(eq(products.id, input.productId))
        .for('update');

      if (!product) {
        throw new NotFoundError('Product not found');
      }

      const previousQuantity = product.stockQuantity;
      const newQuantity = previousQuantity + input.quantityChange;

      if (newQuantity < 0) {
        throw new BadRequestError(
          `Insufficient stock. Available: ${previousQuantity}, requested change: ${input.quantityChange}`,
        );
      }

      const [updatedProduct] = await tx
        .update(products)
        .set({ stockQuantity: newQuantity, updatedAt: new Date() })
        .where(eq(products.id, product.id))
        .returning();

      const [movement] = await tx
        .insert(inventoryMovements)
        .values({
          productId: product.id,
          userId: input.userId,
          type: input.type,
          quantityChange: input.quantityChange,
          previousQuantity,
          newQuantity,
          reason: input.reason?.trim() || null,
        })
        .returning();

      return { product: updatedProduct, movement };
    });
  },

  async listMovements(filters: { page?: number; limit?: number; productId?: string }) {
    const { page, limit, offset } = parsePagination(filters.page, filters.limit);
    const where = filters.productId
      ? eq(inventoryMovements.productId, filters.productId)
      : undefined;

    const [items, [{ total }]] = await Promise.all([
      db.query.inventoryMovements.findMany({
        where,
        with: {
          product: { columns: { id: true, name: true, sku: true } },
          user: { columns: { id: true, name: true, email: true } },
        },
        orderBy: [desc(inventoryMovements.createdAt)],
        limit,
        offset,
      }),
      db.select({ total: count() }).from(inventoryMovements).where(where),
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

  async getLowStockProducts() {
    return db
      .select()
      .from(products)
      .where(lte(products.stockQuantity, products.lowStockThreshold))
      .orderBy(products.stockQuantity);
  },
};
