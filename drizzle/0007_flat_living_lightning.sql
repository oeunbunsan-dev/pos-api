ALTER TABLE "item_units" ALTER COLUMN "unit_name" SET DATA TYPE varchar(64);--> statement-breakpoint
ALTER TABLE "items" ALTER COLUMN "base_unit" SET DATA TYPE varchar(64);--> statement-breakpoint
ALTER TABLE "items" ALTER COLUMN "base_unit" SET DEFAULT 'pcs';--> statement-breakpoint
ALTER TABLE "receiving_lines" ALTER COLUMN "unit_name" SET DATA TYPE varchar(64);--> statement-breakpoint
ALTER TABLE "receiving_lines" ALTER COLUMN "unit_name" SET DEFAULT 'pcs';--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "needs_review" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "receiving_lines" ADD COLUMN "source_line_no" varchar(32);