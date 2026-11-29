SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE "translationRecordSegments" (
	"slug" text NOT NULL,
	"hash" text NOT NULL,
	CONSTRAINT "translationRecordSegments_slug_hash_pk" PRIMARY KEY("slug","hash")
);
--> statement-breakpoint
CREATE TABLE "translationSegmentBackfills" (
	"locale" text PRIMARY KEY NOT NULL,
	"language_version" text NOT NULL,
	"stamp_base" text NOT NULL,
	"records" integer NOT NULL,
	"completed_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "translationSegments" ADD COLUMN "segment_version" text;--> statement-breakpoint
ALTER TABLE "translationSegments" ADD COLUMN "glossary_terms" jsonb;--> statement-breakpoint
CREATE INDEX "translationRecordSegments_by_hash" ON "translationRecordSegments" USING btree ("hash");--> statement-breakpoint
CREATE INDEX "translationSegments_by_glossary_terms" ON "translationSegments" USING gin ("glossary_terms");--> statement-breakpoint
CREATE INDEX "translationSegments_unstamped" ON "translationSegments" USING btree ("locale","prompt_version") WHERE "segment_version" IS NULL;