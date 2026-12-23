import { asc, eq } from 'drizzle-orm';
import { NotFoundError } from '@/common/errors/app-error';
import { db } from '@/db';
import { categories } from '@/db/schema';

export const categoriesService = {
  async list() {
    return db.select().from(categories).orderBy(asc(categories.name));
  },

  async getById(id: string) {
    const category = await db.query.categories.findFirst({
      where: eq(categories.id, id),
    });
    if (!category) {
      throw new NotFoundError('Category not found');
    }
    return category;
  },

  async create(input: { name: string; description?: string; isActive?: boolean }) {
    const [created] = await db
      .insert(categories)
      .values({
        name: input.name.trim(),
        description: input.description?.trim(),
        isActive: input.isActive ?? true,
      })
      .returning();
    return created;
  },

  async update(
    id: string,
    input: { name?: string; description?: string; isActive?: boolean },
  ) {
    const [updated] = await db
      .update(categories)
      .set({
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.description !== undefined ? { description: input.description.trim() } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(categories.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError('Category not found');
    }
    return updated;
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
