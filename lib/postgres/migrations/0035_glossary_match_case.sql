SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "translationGlossary" ADD COLUMN "match_case" text DEFAULT 'auto' NOT NULL;