CREATE TABLE "supplier_item_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"supplier_sku" varchar(128),
	"supplier_item_name" varchar(255),
	"last_cost_price" numeric(12, 2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "supplier_item_codes" ADD CONSTRAINT "supplier_item_codes_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_item_codes" ADD CONSTRAINT "supplier_item_codes_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "supplier_item_codes_supplier_idx" ON "supplier_item_codes" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "supplier_item_codes_item_idx" ON "supplier_item_codes" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "supplier_item_codes_sku_idx" ON "supplier_item_codes" USING btree ("supplier_id","supplier_sku");