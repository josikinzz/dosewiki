SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE "translationRecordSegments" (
	"slug" text NOT NULL,
	"hash" text NOT NULL,
	CONSTRAINT "translationRecordSegments_slug_hash_pk" PRIMARY KEY("slug","hash")
);
--> statement-breakpoint
ALTER TABLE "translationSegments" ADD COLUMN "segment_version" text;--> statement-breakpoint
ALTER TABLE "translationSegments" ADD COLUMN "glossary_terms" jsonb;--> statement-breakpoint
CREATE INDEX "translationRecordSegments_by_hash" ON "translationRecordSegments" USING btree ("hash");--> statement-breakpoint
CREATE INDEX "translationSegments_by_glossary_terms" ON "translationSegments" USING gin ("glossary_terms");