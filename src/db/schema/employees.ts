import {
  boolean,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const employeeRoleEnum = pgEnum('employee_role', [
  'admin',
  'manager',
  'cashier',
  'inventory',
]);

export const EMPLOYEE_PERMISSIONS = [
  'sales',
  'items',
  'customers',
  'suppliers',
  'receiving',
  'reports',
  'employees',
] as const;

export type EmployeePermission = (typeof EMPLOYEE_PERMISSIONS)[number];

export const DEFAULT_ROLE_PERMISSIONS: Record<EmployeeRole, EmployeePermission[]> = {
  admin: [...EMPLOYEE_PERMISSIONS],
  manager: ['sales', 'items', 'customers', 'suppliers', 'receiving', 'reports'],
  cashier: ['sales', 'customers'],
  inventory: ['items', 'suppliers', 'receiving'],
};

export const employees = pgTable('employees', {
  id: uuid('id').defaultRandom().primaryKey(),
  personId: serial('person_id').notNull(),
  name: varchar('name', { length: 150 }).notNull(),
  username: varchar('username', { length: 80 }).notNull().unique(),
  email: varchar('email', { length: 255 }).unique(),
  phoneNumber: varchar('phone_number', { length: 32 }),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  role: employeeRoleEnum('role').notNull().default('cashier'),
  location: varchar('location', { length: 120 }).notNull().default('Phnom Penh'),
  avatarUrl: text('avatar_url'),
  brandName: varchar('brand_name', { length: 150 }),
  brandSubtitle: varchar('brand_subtitle', { length: 150 }),
  brandLogoUrl: text('brand_logo_url'),
  active: boolean('active').notNull().default(true),
  permissions: jsonb('permissions').$type<EmployeePermission[]>().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Employee = typeof employees.$inferSelect;
export type NewEmployee = typeof employees.$inferInsert;
export type EmployeeRole = (typeof employeeRoleEnum.enumValues)[number];
