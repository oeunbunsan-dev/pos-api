import { numeric, pgTable, serial, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

export const suppliers = pgTable('suppliers', {
  id: uuid('id').defaultRandom().primaryKey(),
  personId: serial('person_id').notNull(),
  companyName: varchar('company_name', { length: 200 }).notNull(),
  contactName: varchar('contact_name', { length: 150 }),
  email: varchar('email', { length: 255 }),
  phoneNumber: varchar('phone_number', { length: 32 }),
  accountNumber: varchar('account_number', { length: 64 }),
  location: varchar('location', { length: 120 }).notNull().default('Phnom Penh'),
  address: text('address'),
  balance: numeric('balance', { precision: 12, scale: 2 }).notNull().default('0.00'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Supplier = typeof suppliers.$inferSelect;
export type NewSupplier = typeof suppliers.$inferInsert;
