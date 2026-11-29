SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE "translationCheckFindings" (
	"locale" text NOT NULL,
	"key" text NOT NULL,
	"rule_id" text NOT NULL,
	"rule_digest" text NOT NULL,
	"layer" text NOT NULL,
	"paragraph" text NOT NULL,
	"hash" text NOT NULL,
	"target_digest" text NOT NULL,
	"source" text NOT NULL,
	"target" text NOT NULL,
	"detail" jsonb NOT NULL,
	"records" jsonb NOT NULL,
	"pages" integer NOT NULL,
	"status" text NOT NULL,
	"run_id" text NOT NULL,
	"found_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"decided_by" text,
	"decided_at" bigint,
	"decision" text,
	"section" text,
	"priority" integer DEFAULT 1 NOT NULL,
	"reopened_at" bigint,
	CONSTRAINT "translationCheckFindings_locale_key_pk" PRIMARY KEY("locale","key")
);
--> statement-breakpoint
CREATE TABLE "translationCheckRuns" (
	"id" text PRIMARY KEY NOT NULL,
	"locale" text NOT NULL,
	"check_kind" text NOT NULL,
	"scope" jsonb NOT NULL,
	"trigger" text NOT NULL,
	"status" text NOT NULL,
	"rules" jsonb NOT NULL,
	"rules_digest" text NOT NULL,
	"cursor" text,
	"total" integer DEFAULT 0 NOT NULL,
	"processed" integer DEFAULT 0 NOT NULL,
	"checked" integer DEFAULT 0 NOT NULL,
	"found" integer DEFAULT 0 NOT NULL,
	"estimate" jsonb,
	"usage" jsonb,
	"requested_by" text NOT NULL,
	"requested_at" bigint NOT NULL,
	"started_at" bigint,
	"updated_at" bigint NOT NULL,
	"finished_at" bigint,
	"cancelled_by" text,
	"error" text,
	"pages" jsonb,
	"skipped" integer DEFAULT 0 NOT NULL,
	"stop_reason" text
);
--> statement-breakpoint
CREATE INDEX "translationCheckFindings_open" ON "translationCheckFindings" USING btree ("locale","status","rule_id");--> statement-breakpoint
CREATE INDEX "translationCheckFindings_by_hash" ON "translationCheckFindings" USING btree ("locale","hash");--> statement-breakpoint
CREATE INDEX "translationCheckRuns_by_locale" ON "translationCheckRuns" USING btree ("locale","status","requested_at");