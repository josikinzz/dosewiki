SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "translationGlossary" ADD COLUMN "variants" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "translationGlossary" ADD COLUMN "usage_note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "translationGlossary" ADD COLUMN "reference" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "translationGlossary" ADD COLUMN "label_only" boolean DEFAULT false NOT NULL;