import { eq, sql } from 'drizzle-orm';
import { BadRequestError } from '@/common/errors/app-error';
import { db } from '@/db';
import {
  DEFAULT_ROLE_PERMISSION_MATRIX,
  type EmployeeRole,
  employeeRoleEnum,
  employees,
  type ModuleCrudPermissions,
  PERMISSION_MODULES,
  type PermissionAction,
  type PermissionModule,
  type RolePermissionMatrix,
  rolePermissions,
} from '@/db/schema';

export const ALL_ROLES: readonly EmployeeRole[] = employeeRoleEnum.enumValues;

export interface RolePermissionItem {
  module: PermissionModule;
  canCreate: boolean;
  canView: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

export interface RoleSummary {
  role: EmployeeRole;
  userCount: number;
  isSystemAdmin: boolean;
  permissions: RolePermissionItem[];
}

const CACHE_TTL_MS = 30_000;
let matrixCache: {
  data: Record<EmployeeRole, RolePermissionMatrix>;
  expiresAt: number;
} | null = null;

function cloneDefaultMatrix(): Record<EmployeeRole, RolePermissionMatrix> {
  const result = {} as Record<EmployeeRole, RolePermissionMatrix>;
  for (const role of ALL_ROLES) {
    result[role] = {} as RolePermissionMatrix;
    for (const mod of PERMISSION_MODULES) {
      result[role][mod] = { ...DEFAULT_ROLE_PERMISSION_MATRIX[role][mod] };
    }
  }
  return result;
}

function matrixToItems(matrix: RolePermissionMatrix): RolePermissionItem[] {
  return PERMISSION_MODULES.map((module) => ({
    module,
    canCreate: matrix[module]?.canCreate ?? false,
    canView: matrix[module]?.canView ?? false,
    canEdit: matrix[module]?.canEdit ?? false,
    canDelete: matrix[module]?.canDelete ?? false,
  }));
}

function actionField(action: PermissionAction): keyof ModuleCrudPermissions {
  switch (action) {
    case 'create':
      return 'canCreate';
    case 'view':
      return 'canView';
    case 'edit':
      return 'canEdit';
    case 'delete':
      return 'canDelete';
  }
}

export const rolesService = {
  invalidateCache() {
    matrixCache = null;
  },

  async getAllMatrices(): Promise<Record<EmployeeRole, RolePermissionMatrix>> {
    const now = Date.now();
    if (matrixCache && matrixCache.expiresAt > now) {
      return matrixCache.data;
    }

    const result = cloneDefaultMatrix();
    try {
      const rows = await db.select().from(rolePermissions);
      for (const row of rows) {
        if (result[row.role] && PERMISSION_MODULES.includes(row.module)) {
          result[row.role][row.module] = {
            canCreate: row.canCreate,
            canView: row.canView,
            canEdit: row.canEdit,
            canDelete: row.canDelete,
          };
        }
      }
    } catch {
      // If table is not yet migrated in a test environment, fall back to defaults.
    }

    matrixCache = {
      data: result,
      expiresAt: now + CACHE_TTL_MS,
    };

    return result;
  },

  async getRoleMatrix(role: EmployeeRole): Promise<RolePermissionMatrix> {
    const all = await this.getAllMatrices();
    return all[role] ?? DEFAULT_ROLE_PERMISSION_MATRIX[role];
  },

  async hasPermission(
    role: EmployeeRole,
    module: PermissionModule,
    action: PermissionAction,
  ): Promise<boolean> {
    if (role === 'admin') {
      return true;
    }
    const matrix = await this.getRoleMatrix(role);
    const modPerms = matrix[module];
    if (!modPerms) {
      return false;
    }
    return Boolean(modPerms[actionField(action)]);
  },

  async listRoles(): Promise<{
    roles: RoleSummary[];
    modules: readonly PermissionModule[];
  }> {
    const [matrices, counts] = await Promise.all([
      this.getAllMatrices(),
      db
        .select({
          role: employees.role,
          count: sql<number>`count(*)::int`,
        })
        .from(employees)
        .groupBy(employees.role),
    ]);

    const countMap = new Map<EmployeeRole, number>();
    for (const row of counts) {
      countMap.set(row.role, Number(row.count));
    }

    const roles: RoleSummary[] = ALL_ROLES.map((role) => ({
      role,
      userCount: countMap.get(role) ?? 0,
      isSystemAdmin: role === 'admin',
      permissions: matrixToItems(matrices[role]),
    }));

    return {
      roles,
      modules: PERMISSION_MODULES,
    };
  },

  async getRolePermissions(role: EmployeeRole): Promise<{
    role: EmployeeRole;
    isSystemAdmin: boolean;
    permissions: RolePermissionItem[];
  }> {
    const matrix = await this.getRoleMatrix(role);
    return {
      role,
      isSystemAdmin: role === 'admin',
      permissions: matrixToItems(matrix),
    };
  },

  async updateRolePermissions(
    role: EmployeeRole,
    items: RolePermissionItem[],
  ): Promise<{
    role: EmployeeRole;
    before: RolePermissionItem[];
    after: RolePermissionItem[];
  }> {
    if (role === 'admin') {
      throw new BadRequestError(
        'Super Admin role always has full system permissions and cannot be restricted.',
      );
    }

    const beforeMatrix = await this.getRoleMatrix(role);
    const before = matrixToItems(beforeMatrix);

    const now = new Date();
    const values = items.map((item) => ({
      role,
      module: item.module,
      canCreate: item.canCreate,
      canView: item.canView,
      canEdit: item.canEdit,
      canDelete: item.canDelete,
      updatedAt: now,
    }));

    await db.transaction(async (tx) => {
      for (const val of values) {
        await tx
          .insert(rolePermissions)
          .values(val)
          .onConflictDoUpdate({
            target: [rolePermissions.role, rolePermissions.module],
            set: {
              canCreate: val.canCreate,
              canView: val.canView,
              canEdit: val.canEdit,
              canDelete: val.canDelete,
              updatedAt: now,
            },
          });
      }
    });

    this.invalidateCache();

    // Sync employees.permissions legacy array for this role so older clients stay aligned
    const updatedMatrix = await this.getRoleMatrix(role);
    const legacyModules = (
      ['sales', 'items', 'customers', 'suppliers', 'receiving', 'reports', 'employees'] as const
    ).filter((mod) => {
      const p = updatedMatrix[mod];
      return p.canCreate || p.canView || p.canEdit || p.canDelete;
    });

    await db
      .update(employees)
      .set({ permissions: legacyModules, updatedAt: now })
      .where(eq(employees.role, role));

    return {
      role,
      before,
      after: matrixToItems(updatedMatrix),
    };
  },
};
