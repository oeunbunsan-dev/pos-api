CREATE TABLE "item_units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"unit_name" varchar(32) NOT NULL,
	"conversion_factor" integer DEFAULT 1 NOT NULL,
	"barcode" varchar(64),
	"cost_price" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"selling_price" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"is_base_unit" boolean DEFAULT false NOT NULL,
	"is_default_sale" boolean DEFAULT false NOT NULL,
	"is_default_receive" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_units_barcode_unique" UNIQUE("barcode"),
	CONSTRAINT "item_units_item_id_unit_name_unique" UNIQUE("item_id","unit_name")
);
--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "base_unit" varchar(32) DEFAULT 'pcs' NOT NULL;--> statement-breakpoint
ALTER TABLE "sale_lines" ADD COLUMN "item_unit_id" uuid;--> statement-breakpoint
ALTER TABLE "sale_lines" ADD COLUMN "unit_name" varchar(32) DEFAULT 'pcs' NOT NULL;--> statement-breakpoint
ALTER TABLE "sale_lines" ADD COLUMN "conversion_factor" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "sale_lines" ADD COLUMN "base_quantity" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "receiving_lines" ADD COLUMN "item_unit_id" uuid;--> statement-breakpoint
ALTER TABLE "receiving_lines" ADD COLUMN "unit_name" varchar(32) DEFAULT 'pcs' NOT NULL;--> statement-breakpoint
ALTER TABLE "receiving_lines" ADD COLUMN "conversion_factor" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "receiving_lines" ADD COLUMN "base_quantity" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "item_units" ADD CONSTRAINT "item_units_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_lines" ADD CONSTRAINT "sale_lines_item_unit_id_item_units_id_fk" FOREIGN KEY ("item_unit_id") REFERENCES "public"."item_units"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receiving_lines" ADD CONSTRAINT "receiving_lines_item_unit_id_item_units_id_fk" FOREIGN KEY ("item_unit_id") REFERENCES "public"."item_units"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
UPDATE "sale_lines" SET "base_quantity" = "quantity";--> statement-breakpoint
UPDATE "receiving_lines" SET "base_quantity" = "quantity";--> statement-breakpoint
INSERT INTO "item_units" ("item_id", "unit_name", "conversion_factor", "barcode", "cost_price", "selling_price", "is_base_unit", "is_default_sale", "is_default_receive")
SELECT "id", "base_unit", 1, "upc", "cost_price", "selling_price", true, true, true
FROM "items"
ON CONFLICT ("item_id", "unit_name") DO NOTHING;