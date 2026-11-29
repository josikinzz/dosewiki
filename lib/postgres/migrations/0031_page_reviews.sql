SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE "translationPageReviewHistory" (
	"locale" text NOT NULL,
	"kind" text NOT NULL,
	"slug" text NOT NULL,
	"revision" integer NOT NULL,
	"action" text NOT NULL,
	"actor" text NOT NULL,
	"reason" text NOT NULL,
	"detail" jsonb NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "translationPageReviewHistory_locale_kind_slug_revision_pk" PRIMARY KEY("locale","kind","slug","revision")
);
--> statement-breakpoint
CREATE TABLE "translationPageReviews" (
	"locale" text NOT NULL,
	"kind" text NOT NULL,
	"slug" text NOT NULL,
	"revision" integer NOT NULL,
	"locked" boolean NOT NULL,
	"locked_at" bigint,
	"locked_by" text,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "translationPageReviews_locale_kind_slug_pk" PRIMARY KEY("locale","kind","slug")
);
--> statement-breakpoint
ALTER TABLE "translationWorkerRuns" ADD COLUMN "skipped_approved" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "translationPageReviews_locked" ON "translationPageReviews" USING btree ("locale","locked");