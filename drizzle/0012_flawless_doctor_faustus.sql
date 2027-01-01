ALTER TABLE "item_units" ALTER COLUMN "cost_price" SET DATA TYPE numeric(12, 4);--> statement-breakpoint
ALTER TABLE "item_units" ALTER COLUMN "cost_price" SET DEFAULT '0.0000';--> statement-breakpoint
ALTER TABLE "item_units" ALTER COLUMN "selling_price" SET DATA TYPE numeric(12, 4);--> statement-breakpoint
ALTER TABLE "item_units" ALTER COLUMN "selling_price" SET DEFAULT '0.0000';--> statement-breakpoint
ALTER TABLE "items" ALTER COLUMN "cost_price" SET DATA TYPE numeric(12, 4);--> statement-breakpoint
ALTER TABLE "items" ALTER COLUMN "cost_price" SET DEFAULT '0.0000';--> statement-breakpoint
ALTER TABLE "items" ALTER COLUMN "selling_price" SET DATA TYPE numeric(12, 4);--> statement-breakpoint
ALTER TABLE "items" ALTER COLUMN "selling_price" SET DEFAULT '0.0000';--> statement-breakpoint
ALTER TABLE "sale_lines" ALTER COLUMN "unit_price" SET DATA TYPE numeric(12, 4);--> statement-breakpoint
ALTER TABLE "sale_lines" ALTER COLUMN "unit_cost" SET DATA TYPE numeric(12, 4);