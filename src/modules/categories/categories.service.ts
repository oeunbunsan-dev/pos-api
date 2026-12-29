import { and, asc, count, eq, ilike, ne } from 'drizzle-orm';
import { ConflictError, NotFoundError } from '@/common/errors/app-error';
import { db } from '@/db';
import { categories, items } from '@/db/schema';

export const categoriesService = {
  async list() {
    const [rows, itemCounts] = await Promise.all([
      db.select().from(categories).orderBy(asc(categories.name)),
      db
        .select({
          categoryFullPath: items.categoryFullPath,
          total: count(),
        })
        .from(items)
        .groupBy(items.categoryFullPath),
    ]);

    const countByName = new Map<string, number>();
    for (const row of itemCounts) {
      const key = row.categoryFullPath.trim().toLowerCase();
      countByName.set(key, (countByName.get(key) ?? 0) + Number(row.total));
    }

    return rows.map((cat) => ({
      ...cat,
      itemCount: countByName.get(cat.name.trim().toLowerCase()) ?? 0,
    }));
  },

  async getById(id: string) {
    const category = await db.query.categories.findFirst({
      where: eq(categories.id, id),
    });
    if (!category) {
      throw new NotFoundError('Category not found');
    }
    const [{ total }] = await db
      .select({ total: count() })
      .from(items)
      .where(eq(items.categoryFullPath, category.name));

    return {
      ...category,
      itemCount: Number(total ?? 0),
    };
  },

  async create(input: { name: string; description?: string; isActive?: boolean }) {
    const trimmedName = input.name.trim();
    const [duplicate] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(ilike(categories.name, trimmedName))
      .limit(1);
    if (duplicate) {
      throw new ConflictError(`Category "${trimmedName}" already exists`);
    }

    const [created] = await db
      .insert(categories)
      .values({
        name: trimmedName,
        description: input.description?.trim() || null,
        isActive: input.isActive ?? true,
      })
      .returning();
    return { ...created, itemCount: 0 };
  },

  async update(
    id: string,
    input: { name?: string; description?: string; isActive?: boolean },
  ) {
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(categories)
        .where(eq(categories.id, id))
        .limit(1);
      if (!existing) {
        throw new NotFoundError('Category not found');
      }

      const nextName = input.name !== undefined ? input.name.trim() : existing.name;
      if (input.name !== undefined && nextName.toLowerCase() !== existing.name.toLowerCase()) {
        const [duplicate] = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(and(ilike(categories.name, nextName), ne(categories.id, id)))
          .limit(1);
        if (duplicate) {
          throw new ConflictError(`Category "${nextName}" already exists`);
        }
      }

      const [updated] = await tx
        .update(categories)
        .set({
          ...(input.name !== undefined ? { name: nextName } : {}),
          ...(input.description !== undefined
            ? { description: input.description.trim() || null }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          updatedAt: new Date(),
        })
        .where(eq(categories.id, id))
        .returning();

      if (input.name !== undefined && nextName !== existing.name) {
        await tx
          .update(items)
          .set({ categoryFullPath: nextName, updatedAt: new Date() })
          .where(eq(items.categoryFullPath, existing.name));
      }

      const [{ total }] = await tx
        .select({ total: count() })
        .from(items)
        .where(eq(items.categoryFullPath, updated.name));

      return {
        ...updated,
        itemCount: Number(total ?? 0),
      };
    });
  },

  async remove(id: string) {
    const [deleted] = await db
      .delete(categories)
      .where(eq(categories.id, id))
      .returning();
    if (!deleted) {
      throw new NotFoundError('Category not found');
    }
    return deleted;
  },
};
