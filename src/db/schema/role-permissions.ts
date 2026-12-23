import {
  boolean,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { type EmployeeRole, employeeRoleEnum } from './employees';

export const PERMISSION_MODULES = [
  'dashboard',
  'sales',
  'customers',
  'items',
  'suppliers',
  'receiving',
  'reports',
  'employees',
  'settings',
  'audit_logs',
  'roles',
] as const;

export type PermissionModule = (typeof PERMISSION_MODULES)[number];

export type PermissionAction = 'create' | 'view' | 'edit' | 'delete';

export interface ModuleCrudPermissions {
  canCreate: boolean;
  canView: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

export type RolePermissionMatrix = Record<PermissionModule, ModuleCrudPermissions>;

const FULL_ACCESS: ModuleCrudPermissions = {
  canCreate: true,
  canView: true,
  canEdit: true,
  canDelete: true,
};

const NO_ACCESS: ModuleCrudPermissions = {
  canCreate: false,
  canView: false,
  canEdit: false,
  canDelete: false,
};

const VIEW_ONLY: ModuleCrudPermissions = {
  canCreate: false,
  canView: true,
  canEdit: false,
  canDelete: false,
};

export const DEFAULT_ROLE_PERMISSION_MATRIX: Record<EmployeeRole, RolePermissionMatrix> = {
  admin: {
    dashboard: { ...FULL_ACCESS },
    sales: { ...FULL_ACCESS },
    customers: { ...FULL_ACCESS },
    items: { ...FULL_ACCESS },
    suppliers: { ...FULL_ACCESS },
    receiving: { ...FULL_ACCESS },
    reports: { ...FULL_ACCESS },
    employees: { ...FULL_ACCESS },
    settings: { ...FULL_ACCESS },
    audit_logs: { ...FULL_ACCESS },
    roles: { ...FULL_ACCESS },
  },
  manager: {
    dashboard: { ...VIEW_ONLY },
    sales: { canCreate: true, canView: true, canEdit: true, canDelete: false },
    customers: { ...FULL_ACCESS },
    items: { ...FULL_ACCESS },
    suppliers: { ...FULL_ACCESS },
    receiving: { canCreate: true, canView: true, canEdit: true, canDelete: false },
    reports: { ...VIEW_ONLY },
    employees: { ...VIEW_ONLY },
    settings: { canCreate: false, canView: true, canEdit: true, canDelete: false },
    audit_logs: { ...NO_ACCESS },
    roles: { ...NO_ACCESS },
  },
  cashier: {
    dashboard: { ...VIEW_ONLY },
    sales: { canCreate: true, canView: true, canEdit: false, canDelete: false },
    customers: { canCreate: true, canView: true, canEdit: true, canDelete: false },
    items: { ...VIEW_ONLY },
    suppliers: { ...NO_ACCESS },
    receiving: { ...NO_ACCESS },
    reports: { ...NO_ACCESS },
    employees: { ...NO_ACCESS },
    settings: { ...NO_ACCESS },
    audit_logs: { ...NO_ACCESS },
    roles: { ...NO_ACCESS },
  },
  inventory: {
    dashboard: { ...VIEW_ONLY },
    sales: { ...NO_ACCESS },
    customers: { ...NO_ACCESS },
    items: { canCreate: true, canView: true, canEdit: true, canDelete: false },
    suppliers: { canCreate: true, canView: true, canEdit: true, canDelete: false },
    receiving: { canCreate: true, canView: true, canEdit: true, canDelete: false },
    reports: { ...VIEW_ONLY },
    employees: { ...NO_ACCESS },
    settings: { ...NO_ACCESS },
    audit_logs: { ...NO_ACCESS },
    roles: { ...NO_ACCESS },
  },
};

export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    role: employeeRoleEnum('role').notNull(),
    module: varchar('module', { length: 64 }).$type<PermissionModule>().notNull(),
    canCreate: boolean('can_create').notNull().default(false),
    canView: boolean('can_view').notNull().default(false),
    canEdit: boolean('can_edit').notNull().default(false),
    canDelete: boolean('can_delete').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('role_permissions_role_module_idx').on(table.role, table.module)],
);

export type RolePermissionRow = typeof rolePermissions.$inferSelect;
export type NewRolePermissionRow = typeof rolePermissions.$inferInsert;
