CREATE TABLE IF NOT EXISTS "held_sales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hold_code" varchar(40) NOT NULL,
	"note" text,
	"customer_id" uuid,
	"employee_id" uuid NOT NULL,
	"discount_percent" numeric(5, 2) DEFAULT '0' NOT NULL,
	"estimated_total" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"item_count" integer DEFAULT 0 NOT NULL,
	"lines" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "held_sales_hold_code_unique" UNIQUE("hold_code")
);
--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN IF NOT EXISTS "seller_menu_config" jsonb;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "brand_name" varchar(150);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "brand_subtitle" varchar(150);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "brand_logo_url" text;--> statement-breakpoint
ALTER TABLE "unit_presets" ADD COLUMN IF NOT EXISTS "category_name" varchar(120);--> statement-breakpoint
ALTER TABLE "unit_presets" ADD COLUMN IF NOT EXISTS "brand_name" varchar(120);--> statement-breakpoint
ALTER TABLE "unit_presets" ADD COLUMN IF NOT EXISTS "base_unit" varchar(64);--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'held_sales_customer_id_customers_id_fk') THEN
    ALTER TABLE "held_sales" ADD CONSTRAINT "held_sales_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;
  END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'held_sales_employee_id_employees_id_fk') THEN
    ALTER TABLE "held_sales" ADD CONSTRAINT "held_sales_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;
  END IF;
END $$;
