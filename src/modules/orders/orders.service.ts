import { and, count, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { BadRequestError, NotFoundError } from '@/common/errors/app-error';
import { parsePagination } from '@/common/utils/response';
import { db } from '@/db';
import {
  customers,
  inventoryMovements,
  orderItems,
  orders,
  type OrderStatus,
  type PaymentMethod,
  products,
} from '@/db/schema';

function toCents(amount: number | string): number {
  return Math.round(Number(amount) * 100);
}

function fromCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

function generateOrderNumber(): string {
  const now = new Date();
  const datePart = now.toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomUUID().slice(0, 6).toUpperCase();
  return `ORD-${datePart}-${randomPart}`;
}

export const ordersService = {
  async create(input: {
    cashierId: string;
    customerId?: string | null;
    paymentMethod: PaymentMethod;
    taxRate?: number;
    discountAmount?: number;
    amountPaid: number;
    notes?: string | null;
    items: Array<{ productId: string; quantity: number }>;
  }) {
    // Merge duplicate productIds in the cart
    const quantityByProduct = new Map<string, number>();
    for (const item of input.items) {
      quantityByProduct.set(
        item.productId,
        (quantityByProduct.get(item.productId) ?? 0) + item.quantity,
      );
    }

    const productIds = Array.from(quantityByProduct.keys());

    return db.transaction(async (tx) => {
      const lockedProducts = await tx
        .select()
        .from(products)
        .where(inArray(products.id, productIds))
        .for('update');

      if (lockedProducts.length !== productIds.length) {
        throw new NotFoundError('One or more products were not found');
      }

      const productMap = new Map(lockedProducts.map((p) => [p.id, p]));

      let subtotalCents = 0;
      const preparedItems: Array<{
        product: typeof products.$inferSelect;
        quantity: number;
        unitPriceCents: number;
        lineTotalCents: number;
      }> = [];

      for (const [productId, quantity] of quantityByProduct.entries()) {
        const product = productMap.get(productId)!;
        if (!product.isActive) {
          throw new BadRequestError(`Product "${product.name}" is inactive`);
        }
        if (product.stockQuantity < quantity) {
          throw new BadRequestError(
            `Insufficient stock for "${product.name}". Available: ${product.stockQuantity}, requested: ${quantity}`,
          );
        }

        const unitPriceCents = toCents(product.price);
        const lineTotalCents = unitPriceCents * quantity;
        subtotalCents += lineTotalCents;

        preparedItems.push({ product, quantity, unitPriceCents, lineTotalCents });
      }

      const discountCents = toCents(input.discountAmount ?? 0);
      if (discountCents > subtotalCents) {
        throw new BadRequestError('Discount amount cannot exceed subtotal');
      }

      const taxableCents = subtotalCents - discountCents;
      const taxCents = Math.round(taxableCents * (input.taxRate ?? 0));
      const totalCents = taxableCents + taxCents;
      const amountPaidCents = toCents(input.amountPaid);

      if (amountPaidCents < totalCents) {
        throw new BadRequestError(
          `Insufficient payment. Total is ${fromCents(totalCents)}, received ${fromCents(amountPaidCents)}`,
        );
      }

      const changeCents = amountPaidCents - totalCents;

      const [order] = await tx
        .insert(orders)
        .values({
          orderNumber: generateOrderNumber(),
          customerId: input.customerId ?? null,
          cashierId: input.cashierId,
          status: 'COMPLETED',
          paymentMethod: input.paymentMethod,
          subtotal: fromCents(subtotalCents),
          taxAmount: fromCents(taxCents),
          discountAmount: fromCents(discountCents),
          totalAmount: fromCents(totalCents),
          amountPaid: fromCents(amountPaidCents),
          changeAmount: fromCents(changeCents),
          notes: input.notes?.trim() || null,
        })
        .returning();

      const insertedItems = await tx
        .insert(orderItems)
        .values(
          preparedItems.map(({ product, quantity, unitPriceCents, lineTotalCents }) => ({
            orderId: order.id,
            productId: product.id,
            productName: product.name,
            unitPrice: fromCents(unitPriceCents),
            quantity,
            lineTotal: fromCents(lineTotalCents),
          })),
        )
        .returning();

      for (const { product, quantity } of preparedItems) {
        const previousQuantity = product.stockQuantity;
        const newQuantity = previousQuantity - quantity;

        await tx
          .update(products)
          .set({ stockQuantity: newQuantity, updatedAt: new Date() })
          .where(eq(products.id, product.id));

        await tx.insert(inventoryMovements).values({
          productId: product.id,
          userId: input.cashierId,
          type: 'SALE',
          quantityChange: -quantity,
          previousQuantity,
          newQuantity,
          reason: `Order ${order.orderNumber}`,
          referenceId: order.id,
        });
      }

      if (input.customerId) {
        const earnedPoints = Math.floor(totalCents / 100);
        if (earnedPoints > 0) {
          await tx
            .update(customers)
            .set({
              loyaltyPoints: sql`${customers.loyaltyPoints} + ${earnedPoints}`,
              updatedAt: new Date(),
            })
            .where(eq(customers.id, input.customerId));
        }
      }

      return { ...order, items: insertedItems };
    });
  },

  async list(filters: {
    page?: number;
    limit?: number;
    status?: OrderStatus;
    customerId?: string;
  }) {
    const { page, limit, offset } = parsePagination(filters.page, filters.limit);
    const conditions: SQL[] = [];

    if (filters.status) {
      conditions.push(eq(orders.status, filters.status));
    }
    if (filters.customerId) {
      conditions.push(eq(orders.customerId, filters.customerId));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [items, [{ total }]] = await Promise.all([
      db.query.orders.findMany({
        where,
        with: {
          customer: { columns: { id: true, name: true, phone: true } },
          cashier: { columns: { id: true, name: true, email: true } },
          items: true,
        },
        orderBy: [desc(orders.createdAt)],
        limit,
        offset,
      }),
      db.select({ total: count() }).from(orders).where(where),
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
    const order = await db.query.orders.findFirst({
      where: eq(orders.id, id),
      with: {
        customer: true,
        cashier: { columns: { id: true, name: true, email: true, role: true } },
        items: true,
      },
    });
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    return order;
  },

  async cancel(input: {
    orderId: string;
    userId: string;
    status: 'VOIDED' | 'REFUNDED';
    reason?: string;
  }) {
    return db.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, input.orderId))
        .for('update');

      if (!order) {
        throw new NotFoundError('Order not found');
      }

      if (order.status !== 'COMPLETED') {
        throw new BadRequestError(`Order is already ${order.status}`);
      }

      const items = await tx
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id));

      for (const item of items) {
        const [product] = await tx
          .select()
          .from(products)
          .where(eq(products.id, item.productId))
          .for('update');

        if (product) {
          const previousQuantity = product.stockQuantity;
          const newQuantity = previousQuantity + item.quantity;

          await tx
            .update(products)
            .set({ stockQuantity: newQuantity, updatedAt: new Date() })
            .where(eq(products.id, product.id));

          await tx.insert(inventoryMovements).values({
            productId: product.id,
            userId: input.userId,
            type: input.status === 'VOIDED' ? 'VOID' : 'RETURN',
            quantityChange: item.quantity,
            previousQuantity,
            newQuantity,
            reason: input.reason?.trim() || `${input.status} order ${order.orderNumber}`,
            referenceId: order.id,
          });
        }
      }

      const [updated] = await tx
        .update(orders)
        .set({
          status: input.status,
          notes: input.reason
            ? `${order.notes ? `${order.notes} | ` : ''}${input.status}: ${input.reason}`
            : order.notes,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id))
        .returning();

      return { ...updated, items };
    });
  },
};
