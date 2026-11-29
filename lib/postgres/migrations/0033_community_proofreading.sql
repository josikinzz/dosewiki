SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE "translationApprovalChanges" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"locale" text NOT NULL,
	"kind" text NOT NULL,
	"slug" text NOT NULL,
	"source_id" text NOT NULL,
	"field" text NOT NULL,
	"english" text NOT NULL,
	"earlier_source" text NOT NULL,
	"earlier_target" text NOT NULL,
	"earlier_approver" text NOT NULL,
	"next_target" text NOT NULL,
	"actor" text NOT NULL,
	"revision" integer NOT NULL,
	"glossary" jsonb NOT NULL,
	"created_at" bigint NOT NULL,
	"seen_by" text,
	"seen_at" bigint
);
--> statement-breakpoint
CREATE TABLE "translationCreditNames" (
	"membership_id" text PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"name_key" text NOT NULL,
	"locales" jsonb NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "translationSuggestions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"locale" text NOT NULL,
	"kind" text NOT NULL,
	"slug" text NOT NULL,
	"source_id" text NOT NULL,
	"field" text NOT NULL,
	"source" text NOT NULL,
	"base_target" text,
	"base_revision" integer NOT NULL,
	"proposal" text NOT NULL,
	"note" text,
	"flags" jsonb NOT NULL,
	"proposer" text NOT NULL,
	"status" text NOT NULL,
	"decided_by" text,
	"decided_at" bigint,
	"decision_reason" text,
	"accepted_target" text,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inviteCodes" ADD COLUMN "proofreadLocales" jsonb;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "proofreadLocales" jsonb;--> statement-breakpoint
ALTER TABLE "translationReviewEntries" ADD COLUMN "approved_by" text;--> statement-breakpoint
ALTER TABLE "translationCreditNames" ADD CONSTRAINT "translationCreditNames_membership_id_memberships__id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."memberships"("_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "translationApprovalChanges_open" ON "translationApprovalChanges" USING btree ("locale","seen_at");--> statement-breakpoint
CREATE UNIQUE INDEX "translationCreditNames_name_key" ON "translationCreditNames" USING btree ("name_key");--> statement-breakpoint
CREATE INDEX "translationSuggestions_by_locale_status" ON "translationSuggestions" USING btree ("locale","status","kind","slug");--> statement-breakpoint
CREATE INDEX "translationSuggestions_by_proposer" ON "translationSuggestions" USING btree ("proposer","created_at");--> statement-breakpoint
CREATE INDEX "translationSuggestions_by_source" ON "translationSuggestions" USING btree ("locale","source_id","status");--> statement-breakpoint
UPDATE "translationReviewEntries" e SET "approved_by" = (
	SELECT m."_id" FROM "translationReviewHistory" h JOIN "memberships" m ON m."email" = lower(h."actor")
	WHERE h."locale" = e."locale" AND h."scope" = e."scope" AND h."source_id" = e."source_id" AND h."action" IN ('approve', 'page-approve')
	ORDER BY h."revision" DESC LIMIT 1
) WHERE e."scope" = 'narrative' AND e."approved" IS NOT NULL;