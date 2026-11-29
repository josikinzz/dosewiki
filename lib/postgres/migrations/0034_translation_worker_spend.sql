SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "translationWorkerRuns" ADD COLUMN "segments_sent" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "translationWorkerRuns" ADD COLUMN "usage_by_run" jsonb DEFAULT '{}'::jsonb NOT NULL;