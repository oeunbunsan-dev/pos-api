import { createHash } from 'node:crypto';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { ConflictError, NotFoundError, UnauthorizedError } from '@/common/errors/app-error';
import { db, queryClient } from '@/db';
import {
  DEFAULT_ROLE_PERMISSIONS,
  type Employee,
  type EmployeePermission,
  type EmployeeRole,
  employees,
  refreshTokens,
} from '@/db/schema';

export interface AuthEmployeeProfile {
  id: string;
  personId: number;
  name: string;
  username: string;
  email: string | null;
  phoneNumber: string | null;
  role: EmployeeRole;
  location: string;
  avatarUrl: string | null;
  brandName: string | null;
  brandSubtitle: string | null;
  brandLogoUrl: string | null;
  active: boolean;
  permissions: EmployeePermission[];
  createdAt: Date;
  updatedAt: Date;
}

let employeeBrandColumnsEnsured = false;

export async function ensureEmployeeBrandColumns() {
  if (employeeBrandColumnsEnsured) return;
  try {
    await queryClient.unsafe(`
      ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "brand_name" varchar(150);
      ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "brand_subtitle" varchar(150);
      ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "brand_logo_url" text;
    `);
    employeeBrandColumnsEnsured = true;
  } catch {
    // Ignore in environments where schema is managed externally
  }
}

export function toAuthEmployeeProfile(employee: Employee): AuthEmployeeProfile {
  return {
    id: employee.id,
    personId: employee.personId,
    name: employee.name,
    username: employee.username,
    email: employee.email,
    phoneNumber: employee.phoneNumber,
    role: employee.role,
    location: employee.location,
    avatarUrl: employee.avatarUrl ?? null,
    brandName: employee.brandName ?? null,
    brandSubtitle: employee.brandSubtitle ?? null,
    brandLogoUrl: employee.brandLogoUrl ?? null,
    active: employee.active,
    permissions: employee.permissions ?? [],
    createdAt: employee.createdAt,
    updatedAt: employee.updatedAt,
  };
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function generateUsernameFromEmail(email: string): string {
  const prefix = email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
  return prefix || `user${Date.now()}`;
}

export const authService = {
  async register(input: {
    name: string;
    email: string;
    password: string;
    username?: string;
    role?: EmployeeRole;
    location?: string;
  }): Promise<AuthEmployeeProfile> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existingEmail = await db.query.employees.findFirst({
      where: eq(employees.email, normalizedEmail),
    });

    if (existingEmail) {
      throw new ConflictError('An account with this email already exists');
    }

    let username = (input.username?.trim().toLowerCase() || generateUsernameFromEmail(normalizedEmail));
    const existingUsername = await db.query.employees.findFirst({
      where: eq(employees.username, username),
    });
    if (existingUsername) {
      username = `${username}_${Math.floor(1000 + Math.random() * 9000)}`;
    }

    const passwordHash = await Bun.password.hash(input.password, {
      algorithm: 'bcrypt',
      cost: 10,
    });

    const role: EmployeeRole = input.role ?? 'cashier';
    const permissions = DEFAULT_ROLE_PERMISSIONS[role];

    const [created] = await db
      .insert(employees)
      .values({
        name: input.name.trim(),
        username,
        email: normalizedEmail,
        passwordHash,
        role,
        location: input.location?.trim() || 'Phnom Penh',
        active: true,
        permissions,
      })
      .returning();

    return toAuthEmployeeProfile(created);
  },

  async login(input: { email: string; password: string }): Promise<AuthEmployeeProfile> {
    await ensureEmployeeBrandColumns();
    const normalizedEmail = input.email.trim().toLowerCase();
    const employee = await db.query.employees.findFirst({
      where: eq(employees.email, normalizedEmail),
    });

    if (!employee) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (!employee.active) {
      throw new UnauthorizedError('Account is inactive. Please contact an administrator.');
    }

    const valid = await Bun.password.verify(input.password, employee.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    return toAuthEmployeeProfile(employee);
  },

  async saveRefreshToken(employeeId: string, token: string, ttlDays = 30): Promise<void> {
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
    await db.insert(refreshTokens).values({
      employeeId,
      tokenHash: hashToken(token),
      expiresAt,
    });
  },

  async verifyAndConsumeRefreshToken(token: string): Promise<AuthEmployeeProfile> {
    const tokenHash = hashToken(token);
    const stored = await db.query.refreshTokens.findFirst({
      where: and(eq(refreshTokens.tokenHash, tokenHash), isNull(refreshTokens.revokedAt)),
    });

    if (!stored || stored.expiresAt < new Date()) {
      throw new UnauthorizedError('Refresh token is invalid or expired');
    }

    const employee = await db.query.employees.findFirst({
      where: eq(employees.id, stored.employeeId),
    });

    if (!employee || !employee.active) {
      throw new UnauthorizedError('Account is inactive or no longer exists');
    }

    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.id, stored.id));

    return toAuthEmployeeProfile(employee);
  },

  async revokeRefreshTokens(employeeId: string, specificToken?: string): Promise<void> {
    if (specificToken) {
      await db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(refreshTokens.employeeId, employeeId),
            eq(refreshTokens.tokenHash, hashToken(specificToken)),
          ),
        );
      return;
    }

    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.employeeId, employeeId), isNull(refreshTokens.revokedAt)));
  },

  async getById(id: string): Promise<AuthEmployeeProfile> {
    await ensureEmployeeBrandColumns();
    const employee = await db.query.employees.findFirst({
      where: eq(employees.id, id),
    });

    if (!employee) {
      throw new NotFoundError('Employee not found');
    }

    return toAuthEmployeeProfile(employee);
  },

  async updateMe(
    id: string,
    input: {
      name?: string;
      username?: string;
      email?: string | null;
      phoneNumber?: string | null;
      location?: string;
      avatarUrl?: string | null;
      brandName?: string | null;
      brandSubtitle?: string | null;
      brandLogoUrl?: string | null;
    },
  ): Promise<AuthEmployeeProfile> {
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
    if (input.location !== undefined) updates.location = input.location.trim();
    if (input.avatarUrl !== undefined) updates.avatarUrl = input.avatarUrl?.trim() || null;
    if (input.brandName !== undefined) updates.brandName = input.brandName?.trim() || null;
    if (input.brandSubtitle !== undefined) updates.brandSubtitle = input.brandSubtitle?.trim() || null;
    if (input.brandLogoUrl !== undefined) updates.brandLogoUrl = input.brandLogoUrl?.trim() || null;

    const [updated] = await db
      .update(employees)
      .set(updates)
      .where(eq(employees.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError('Employee not found');
    }

    return toAuthEmployeeProfile(updated);
  },

  async listUsers(): Promise<AuthEmployeeProfile[]> {
    const rows = await db.select().from(employees).orderBy(desc(employees.createdAt));
    return rows.map(toAuthEmployeeProfile);
  },
};
