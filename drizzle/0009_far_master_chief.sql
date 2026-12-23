ALTER TABLE "sale_lines" ADD COLUMN "discount_type" varchar(16) DEFAULT 'percent' NOT NULL;--> statement-breakpoint
ALTER TABLE "sale_lines" ADD COLUMN "discount_value" numeric(12, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "sale_lines" ADD COLUMN "discount_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL;