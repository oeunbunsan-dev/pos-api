import { and, count, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { BadRequestError, ConflictError, NotFoundError } from '@/common/errors/app-error';
import { parsePagination } from '@/common/utils/response';
import { db } from '@/db';
import {
  DEFAULT_ROLE_PERMISSIONS,
  type Employee,
  type EmployeePermission,
  type EmployeeRole,
  employees,
} from '@/db/schema';
import { ensureEmployeeBrandColumns } from '@/modules/auth/auth.service';

export function formatEmployee(e: Employee) {
  return {
    id: e.id,
    personId: e.personId,
    name: e.name,
    username: e.username,
    email: e.email ?? null,
    phoneNumber: e.phoneNumber ?? null,
    role: e.role,
    location: e.location,
    avatarUrl: e.avatarUrl ?? null,
    brandName: e.brandName ?? null,
    brandSubtitle: e.brandSubtitle ?? null,
    brandLogoUrl: e.brandLogoUrl ?? null,
    active: e.active,
    permissions: e.permissions ?? [],
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  };
}

export const employeesService = {
  async list(filters: { page?: number; limit?: number; search?: string; role?: EmployeeRole }) {
    await ensureEmployeeBrandColumns();
    const { page, limit, offset } = parsePagination(filters.page ?? 1, filters.limit ?? 8);

    const conditions = [];
    const term = filters.search?.trim();
    if (term) {
      conditions.push(
        or(
          ilike(employees.name, `%${term}%`),
          ilike(employees.username, `%${term}%`),
          ilike(employees.email, `%${term}%`),
          ilike(employees.phoneNumber, `%${term}%`),
          sql`CAST(${employees.personId} AS TEXT) ILIKE ${`%${term}%`}`,
        ),
      );
    }

    if (filters.role) {
      conditions.push(eq(employees.role, filters.role));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, [{ total }]] = await Promise.all([
      db
        .select()
        .from(employees)
        .where(where)
        .orderBy(desc(employees.createdAt))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() }).from(employees).where(where),
    ]);

    return {
      items: rows.map(formatEmployee),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async getById(id: string) {
    const employee = await db.query.employees.findFirst({
      where: eq(employees.id, id),
    });
    if (!employee) {
      throw new NotFoundError('Employee not found');
    }
    return formatEmployee(employee);
  },

  async create(input: {
    name: string;
    username: string;
    email?: string | null;
    phoneNumber?: string | null;
    password: string;
    role: EmployeeRole;
    location?: string;
    avatarUrl?: string | null;
    active?: boolean;
    permissions?: EmployeePermission[];
  }) {
    const normalizedUsername = input.username.trim().toLowerCase();
    const normalizedEmail = input.email?.trim().toLowerCase() || null;

    const existingUsername = await db.query.employees.findFirst({
      where: eq(employees.username, normalizedUsername),
    });
    if (existingUsername) {
      throw new ConflictError(`Username "${normalizedUsername}" is already taken`);
    }

    if (normalizedEmail) {
      const existingEmail = await db.query.employees.findFirst({
        where: eq(employees.email, normalizedEmail),
      });
      if (existingEmail) {
        throw new ConflictError(`Email "${normalizedEmail}" is already in use`);
      }
    }

    const passwordHash = await Bun.password.hash(input.password, {
      algorithm: 'bcrypt',
      cost: 10,
    });

    const [created] = await db
      .insert(employees)
      .values({
        name: input.name.trim(),
        username: normalizedUsername,
        email: normalizedEmail,
        phoneNumber: input.phoneNumber?.trim() || null,
        passwordHash,
        role: input.role,
        location: input.location?.trim() || 'Phnom Penh',
        avatarUrl: input.avatarUrl?.trim() || null,
        brandName: (input as { brandName?: string | null }).brandName?.trim() || null,
        brandSubtitle: (input as { brandSubtitle?: string | null }).brandSubtitle?.trim() || null,
        brandLogoUrl: (input as { brandLogoUrl?: string | null }).brandLogoUrl?.trim() || null,
        active: input.active ?? true,
        permissions: input.permissions ?? DEFAULT_ROLE_PERMISSIONS[input.role],
      })
      .returning();

    return formatEmployee(created);
  },

  async update(
    id: string,
    input: {
      name?: string;
      username?: string;
      email?: string | null;
      phoneNumber?: string | null;
      password?: string;
      role?: EmployeeRole;
      location?: string;
      avatarUrl?: string | null;
      brandName?: string | null;
      brandSubtitle?: string | null;
      brandLogoUrl?: string | null;
      active?: boolean;
      permissions?: EmployeePermission[];
    },
  ) {
    await ensureEmployeeBrandColumns();
    const updates: Partial<typeof employees.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (input.name !== undefined) updates.name = input.name.trim();
    if (input.username !== undefined) {
      const normalizedUsername = input.username.trim().toLowerCase();
      const existing = await db.query.employees.findFirst({
        where: eq(employees.username, normalizedUsername),
      });
      if (existing && existing.id !== id) {
        throw new ConflictError(`Username "${normalizedUsername}" is already taken`);
      }
      updates.username = normalizedUsername;
    }
    if (input.email !== undefined) {
      const normalizedEmail = input.email?.trim().toLowerCase() || null;
      if (normalizedEmail) {
        const existing = await db.query.employees.findFirst({
          where: eq(employees.email, normalizedEmail),
        });
        if (existing && existing.id !== id) {
          throw new ConflictError(`Email "${normalizedEmail}" is already in use`);
        }
      }
      updates.email = normalizedEmail;
    }
    if (input.phoneNumber !== undefined) updates.phoneNumber = input.phoneNumber?.trim() || null;
    if (input.password !== undefined) {
      updates.passwordHash = await Bun.password.hash(input.password, {
        algorithm: 'bcrypt',
        cost: 10,
      });
    }
    if (input.role !== undefined) updates.role = input.role;
    if (input.location !== undefined) updates.location = input.location.trim();
    if (input.avatarUrl !== undefined) updates.avatarUrl = input.avatarUrl?.trim() || null;
    if (input.brandName !== undefined) updates.brandName = input.brandName?.trim() || null;
    if (input.brandSubtitle !== undefined) updates.brandSubtitle = input.brandSubtitle?.trim() || null;
    if (input.brandLogoUrl !== undefined) updates.brandLogoUrl = input.brandLogoUrl?.trim() || null;
    if (input.active !== undefined) updates.active = input.active;
    if (input.permissions !== undefined) updates.permissions = input.permissions;

    const [updated] = await db
      .update(employees)
      .set(updates)
      .where(eq(employees.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError('Employee not found');
    }
    return formatEmployee(updated);
  },

  async setStatus(id: string, active: boolean, actorId: string) {
    if (id === actorId && !active) {
      throw new BadRequestError('You cannot deactivate your own account');
    }

    const [updated] = await db
      .update(employees)
      .set({ active, updatedAt: new Date() })
      .where(eq(employees.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError('Employee not found');
    }
    return formatEmployee(updated);
  },

  async remove(id: string, actorId: string) {
    if (id === actorId) {
      throw new BadRequestError('You cannot delete your own account');
    }

    const [deleted] = await db.delete(employees).where(eq(employees.id, id)).returning();
    if (!deleted) {
      throw new NotFoundError('Employee not found');
    }
    return deleted;
  },

  async bulkRemove(ids: string[], actorId: string) {
    if (ids.includes(actorId)) {
      throw new BadRequestError('You cannot delete your own account');
    }

    const deleted = await db
      .delete(employees)
      .where(inArray(employees.id, ids))
      .returning({ id: employees.id });
    return { deletedCount: deleted.length, ids: deleted.map((d) => d.id) };
  },
};
