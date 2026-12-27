import { eq, sql } from 'drizzle-orm';
import { BadRequestError } from '@/common/errors/app-error';
import { db, queryClient } from '@/db';
import {
  DEFAULT_ROLE_PERMISSION_MATRIX,
  DEFAULT_SELLER_MENU_CONFIG,
  type EmployeeRole,
  employeeRoleEnum,
  employees,
  type ModuleCrudPermissions,
  PERMISSION_MODULES,
  type PermissionAction,
  type PermissionModule,
  type RolePermissionMatrix,
  rolePermissions,
  SELLER_MENU_ITEM_IDS,
  type SellerMenuItemConfig,
  type SellerMenuItemId,
  storeSettings,
} from '@/db/schema';

export const ALL_ROLES: readonly EmployeeRole[] = employeeRoleEnum.enumValues;
// Only expose Developer ('admin') and Seller ('cashier') in role management
export const ACTIVE_ROLES: readonly EmployeeRole[] = ['admin', 'cashier'];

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
let sellerMenuColumnEnsured = false;

async function ensureSellerMenuColumn() {
  if (sellerMenuColumnEnsured) return;
  try {
    await queryClient.unsafe(
      'ALTER TABLE "store_settings" ADD COLUMN IF NOT EXISTS "seller_menu_config" jsonb;',
    );
    sellerMenuColumnEnsured = true;
  } catch {
    // Ignore in environments where schema is managed externally
  }
}

function normalizeSellerMenuConfig(
  raw: SellerMenuItemConfig[] | null | undefined,
  explicitDefaultId?: SellerMenuItemId,
): { items: SellerMenuItemConfig[]; defaultItemId: SellerMenuItemId } {
  const allowed = new Set<string>(SELLER_MENU_ITEM_IDS);
  const seen = new Set<SellerMenuItemId>();
  const normalized: SellerMenuItemConfig[] = [];

  if (Array.isArray(raw)) {
    const sorted = [...raw].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    for (const item of sorted) {
      if (item && allowed.has(item.id) && !seen.has(item.id)) {
        seen.add(item.id);
        normalized.push({
          id: item.id,
          visible: Boolean(item.visible),
          order: normalized.length,
          isDefault: Boolean(item.isDefault),
        });
      }
    }
  }

  for (const fallback of DEFAULT_SELLER_MENU_CONFIG) {
    if (!seen.has(fallback.id)) {
      seen.add(fallback.id);
      normalized.push({
        id: fallback.id,
        visible: fallback.visible,
        order: normalized.length,
        isDefault: Boolean(fallback.isDefault),
      });
    }
  }

  let resolvedDefaultId: SellerMenuItemId | undefined = explicitDefaultId;
  if (resolvedDefaultId && !normalized.some((i) => i.id === resolvedDefaultId && i.visible)) {
    resolvedDefaultId = undefined;
  }
  if (!resolvedDefaultId) {
    resolvedDefaultId = normalized.find((i) => i.isDefault && i.visible)?.id;
  }
  if (!resolvedDefaultId) {
    resolvedDefaultId = normalized.find((i) => i.visible)?.id ?? 'dashboard';
  }

  const finalItems = normalized.map((item) => ({
    ...item,
    isDefault: item.id === resolvedDefaultId,
  }));

  return {
    items: finalItems,
    defaultItemId: resolvedDefaultId,
  };
}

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

    const roles: RoleSummary[] = ACTIVE_ROLES.map((role) => ({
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

  async getSellerMenuConfig(): Promise<{
    items: SellerMenuItemConfig[];
    defaultItemId: SellerMenuItemId;
  }> {
    await ensureSellerMenuColumn();
    try {
      const [row] = await db
        .select({ sellerMenuConfig: storeSettings.sellerMenuConfig })
        .from(storeSettings)
        .where(eq(storeSettings.id, 'default'))
        .limit(1);
      return normalizeSellerMenuConfig(row?.sellerMenuConfig);
    } catch {
      return normalizeSellerMenuConfig(null);
    }
  },

  async updateSellerMenuConfig(
    inputItems: SellerMenuItemConfig[],
    defaultItemId?: SellerMenuItemId,
  ): Promise<{
    before: SellerMenuItemConfig[];
    after: SellerMenuItemConfig[];
    defaultItemId: SellerMenuItemId;
  }> {
    await ensureSellerMenuColumn();
    const current = await this.getSellerMenuConfig();
    const normalized = normalizeSellerMenuConfig(inputItems, defaultItemId);
    const now = new Date();

    const [existing] = await db
      .select({ id: storeSettings.id })
      .from(storeSettings)
      .where(eq(storeSettings.id, 'default'))
      .limit(1);

    if (existing) {
      await db
        .update(storeSettings)
        .set({ sellerMenuConfig: normalized.items, updatedAt: now })
        .where(eq(storeSettings.id, 'default'));
    } else {
      await db
        .insert(storeSettings)
        .values({
          id: 'default',
          sellerMenuConfig: normalized.items,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: storeSettings.id,
          set: { sellerMenuConfig: normalized.items, updatedAt: now },
        });
    }

    return {
      before: current.items,
      after: normalized.items,
      defaultItemId: normalized.defaultItemId,
    };
  },
};
