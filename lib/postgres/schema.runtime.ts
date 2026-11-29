import { sql } from "drizzle-orm";
import { bigint, bigserial, boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, uniqueIndex } from "drizzle-orm/pg-core";
import { memberships } from "./schema.generated";

export const documentIds = pgTable(
  "documentIds",
  {
    _id: text("_id").primaryKey(),
    table: text("table").notNull(),
  },
  (t) => [index("documentIds_by_table").on(t.table)],
);

export const storageObjects = pgTable("storageObjects", {
  storage_id: text("storage_id").primaryKey(),
  url: text("url").notNull(),
  content_type: text("content_type"),
  size: bigint("size", { mode: "number" }),
  sha256: text("sha256"),
  r2_key: text("r2_key"),
});

export const translationSegments = pgTable(
  "translationSegments",
  {
    locale: text("locale").notNull(),
    hash: text("hash").notNull(),
    source: text("source").notNull(),
    target: text("target").notNull(),
    model: text("model").notNull(),
    prompt_version: text("prompt_version").notNull(),
    created_at: bigint("created_at", { mode: "number" }).notNull(),
    segment_version: text("segment_version"),
    glossary_terms: jsonb("glossary_terms").$type<Record<string, string>>(),
  },
  (t) => [
    primaryKey({ columns: [t.locale, t.hash] }),
    index("translationSegments_by_prompt").on(t.locale, t.prompt_version),
    index("translationSegments_by_glossary_terms").using("gin", t.glossary_terms),
    index("translationSegments_unstamped").on(t.locale, t.prompt_version).where(sql`"segment_version" IS NULL`),
  ],
);

export const translationSegmentBackfills = pgTable("translationSegmentBackfills", {
  locale: text("locale").primaryKey(),
  language_version: text("language_version").notNull(),
  stamp_base: text("stamp_base").notNull(),
  records: integer("records").notNull(),
  completed_at: bigint("completed_at", { mode: "number" }).notNull(),
});

export const translationRecordSegments = pgTable(
  "translationRecordSegments",
  {
    slug: text("slug").notNull(),
    hash: text("hash").notNull(),
  },
  (t) => [primaryKey({ columns: [t.slug, t.hash] }), index("translationRecordSegments_by_hash").on(t.hash)],
);

export const translationJobs = pgTable(
  "translationJobs",
  {
    locale: text("locale").notNull(),
    slug: text("slug").notNull(),
    requested_at: bigint("requested_at", { mode: "number" }).notNull(),
    claimed_at: bigint("claimed_at", { mode: "number" }),
    completed_at: bigint("completed_at", { mode: "number" }),
    attempts: integer("attempts").notNull().default(0),
    last_error: text("last_error"),
    mode: text("mode").notNull().default("incremental"),
    run_id: text("run_id"),
    terminal_status: text("terminal_status"),
    next_attempt_at: bigint("next_attempt_at", { mode: "number" }),
  },
  (t) => [
    primaryKey({ columns: [t.locale, t.slug, t.mode] }),
    index("translationJobs_due").on(t.mode, t.locale, t.completed_at, t.claimed_at),
    index("translationJobs_run").on(t.run_id, t.completed_at),
  ],
);

export const translationWorkerLeases = pgTable("translationWorkerLeases", {
  mode: text("mode").primaryKey(),
  owner: text("owner").notNull(),
  expires_at: bigint("expires_at", { mode: "number" }).notNull(),
});

export const translationWorkerRuns = pgTable(
  "translationWorkerRuns",
  {
    id: text("id").primaryKey(),
    mode: text("mode").notNull(),
    lease_held: boolean("lease_held").notNull(),
    started_at: bigint("started_at", { mode: "number" }).notNull(),
    duration_ms: integer("duration_ms").notNull(),
    claimed: integer("claimed").notNull(),
    completed: integer("completed").notNull(),
    failed: integer("failed").notNull(),
    exhausted: integer("exhausted").notNull(),
    cache_pending: integer("cache_pending").notNull(),
    prompt_tokens: bigint("prompt_tokens", { mode: "number" }).notNull(),
    completion_tokens: bigint("completion_tokens", { mode: "number" }).notNull(),
    requests: integer("requests").notNull(),
    skipped_approved: integer("skipped_approved").notNull().default(0),
    first_error: text("first_error"),
    segments_sent: integer("segments_sent").notNull().default(0),
    usage_by_run: jsonb("usage_by_run").$type<Record<string, { prompt: number; completion: number; requests: number; segments: number }>>().notNull().default({}),
  },
  (t) => [index("translationWorkerRuns_by_mode").on(t.mode, t.started_at)],
);

export const translationCacheJobs = pgTable(
  "translationCacheJobs",
  {
    locale: text("locale").notNull(),
    slug: text("slug").notNull(),
    mode: text("mode").notNull(),
    targets: text("targets").notNull(),
    requested_at: bigint("requested_at", { mode: "number" }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    next_attempt_at: bigint("next_attempt_at", { mode: "number" }),
    last_error: text("last_error"),
  },
  (t) => [primaryKey({ columns: [t.locale, t.slug, t.mode] }), index("translationCacheJobs_due").on(t.requested_at)],
);

export const translationRejections = pgTable(
  "translationRejections",
  {
    locale: text("locale").notNull(),
    hash: text("hash").notNull(),
    source: text("source").notNull(),
    defects: text("defects").notNull(),
    attempts: integer("attempts").notNull().default(1),
    last_tried_at: bigint("last_tried_at", { mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.locale, t.hash] })],
);

export const translationGlossary = pgTable(
  "translationGlossary",
  {
    locale: text("locale").notNull(),
    term: text("term").notNull(),
    target: text("target").notNull(),
    kind: text("kind").notNull(),
    status: text("status").notNull(),
    source: text("source").notNull(),
    reviewed_at: bigint("reviewed_at", { mode: "number" }),
    reviewed_by: text("reviewed_by"),
    retranslated_at: bigint("retranslated_at", { mode: "number" }),
    retranslation_requested_at: bigint("retranslation_requested_at", { mode: "number" }),
    updated_at: bigint("updated_at", { mode: "number" }).notNull(),
    variants: jsonb("variants").$type<string[]>().notNull().default([]),
    usage_note: text("usage_note").notNull().default(""),
    reference: text("reference").notNull().default(""),
    label_only: boolean("label_only").notNull().default(false),
    match_case: text("match_case").notNull().default("auto"),
  },
  (t) => [primaryKey({ columns: [t.locale, t.term] }), index("translationGlossary_by_status").on(t.locale, t.status)],
);

export const translationGlossaryTerms = pgTable("translationGlossaryTerms", {
  term: text("term").primaryKey(),
  kind: text("kind").notNull(),
  gloss: text("gloss").notNull(),
  updated_at: bigint("updated_at", { mode: "number" }).notNull(),
  updated_by: text("updated_by"),
});

export const localizedPublicationIndexes = pgTable(
  "localizedPublicationIndexes",
  {
    locale: text("locale").notNull(),
    publication_id: text("publication_id").notNull(),
    source_revision: text("source_revision").notNull(),
    overlay_revision: text("overlay_revision"),
    dependency_hashes: text("dependency_hashes").array().notNull().default([]),
    dirty: boolean("dirty").notNull().default(true),
    title: text("title"),
    short_description: text("short_description"),
    index_description: text("index_description"),
    read_minutes: integer("read_minutes"),
  },
  (t) => [primaryKey({ columns: [t.locale, t.publication_id] })],
);

export const localizedPublicationIndexState = pgTable("localizedPublicationIndexState", {
  key: text("key").primaryKey(),
  revision: bigint("revision", { mode: "number" }).notNull().default(0),
});

export const subscribeRateLimitBuckets = pgTable(
  "subscribeRateLimitBuckets",
  {
    name: text("name").notNull(),
    key: text("key").notNull(),
    value: doublePrecision("value").notNull(),
    ts: doublePrecision("ts").notNull(),
    expires_at: bigint("expires_at", { mode: "number" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.name, t.key] }),
    index("subscribeRateLimitBuckets_by_expiry").on(t.expires_at),
  ],
);

export const translationReviewEntries = pgTable("translationReviewEntries", {
  locale: text("locale").notNull(),
  scope: text("scope").notNull(),
  source_id: text("source_id").notNull(),
  revision: integer("revision").notNull(),
  draft: jsonb("draft"),
  approved: jsonb("approved"),
  approved_by: text("approved_by"),
  updated_at: bigint("updated_at", { mode: "number" }).notNull(),
}, (t) => [primaryKey({ columns: [t.locale, t.scope, t.source_id] })]);

export const translationReviewHistory = pgTable("translationReviewHistory", {
  locale: text("locale").notNull(),
  scope: text("scope").notNull(),
  source_id: text("source_id").notNull(),
  revision: integer("revision").notNull(),
  action: text("action").notNull(),
  before_state: jsonb("before_state").notNull(),
  after_state: jsonb("after_state").notNull(),
  actor: text("actor").notNull(),
  reason: text("reason").notNull(),
  created_at: bigint("created_at", { mode: "number" }).notNull(),
}, (t) => [primaryKey({ columns: [t.locale, t.scope, t.source_id, t.revision] })]);

export const translationPageReviews = pgTable("translationPageReviews", {
  locale: text("locale").notNull(),
  kind: text("kind").notNull(),
  slug: text("slug").notNull(),
  revision: integer("revision").notNull(),
  locked: boolean("locked").notNull(),
  locked_at: bigint("locked_at", { mode: "number" }),
  locked_by: text("locked_by"),
  updated_at: bigint("updated_at", { mode: "number" }).notNull(),
}, (t) => [primaryKey({ columns: [t.locale, t.kind, t.slug] }), index("translationPageReviews_locked").on(t.locale, t.locked)]);

export const translationPageReviewHistory = pgTable("translationPageReviewHistory", {
  locale: text("locale").notNull(),
  kind: text("kind").notNull(),
  slug: text("slug").notNull(),
  revision: integer("revision").notNull(),
  action: text("action").notNull(),
  actor: text("actor").notNull(),
  reason: text("reason").notNull(),
  detail: jsonb("detail").notNull(),
  created_at: bigint("created_at", { mode: "number" }).notNull(),
}, (t) => [primaryKey({ columns: [t.locale, t.kind, t.slug, t.revision] })]);

export const translationCheckRuns = pgTable("translationCheckRuns", {
  id: text("id").primaryKey(),
  locale: text("locale").notNull(),
  check_kind: text("check_kind").notNull(),
  scope: jsonb("scope").notNull(),
  trigger: text("trigger").notNull(),
  status: text("status").notNull(),
  rules: jsonb("rules").notNull(),
  rules_digest: text("rules_digest").notNull(),
  cursor: text("cursor"),
  total: integer("total").notNull().default(0),
  processed: integer("processed").notNull().default(0),
  checked: integer("checked").notNull().default(0),
  found: integer("found").notNull().default(0),
  estimate: jsonb("estimate"),
  usage: jsonb("usage"),
  requested_by: text("requested_by").notNull(),
  requested_at: bigint("requested_at", { mode: "number" }).notNull(),
  started_at: bigint("started_at", { mode: "number" }),
  updated_at: bigint("updated_at", { mode: "number" }).notNull(),
  finished_at: bigint("finished_at", { mode: "number" }),
  cancelled_by: text("cancelled_by"),
  error: text("error"),
  pages: jsonb("pages"),
  skipped: integer("skipped").notNull().default(0),
  stop_reason: text("stop_reason"),
}, (t) => [index("translationCheckRuns_by_locale").on(t.locale, t.status, t.requested_at)]);

export const translationCheckFindings = pgTable("translationCheckFindings", {
  locale: text("locale").notNull(),
  key: text("key").notNull(),
  rule_id: text("rule_id").notNull(),
  rule_digest: text("rule_digest").notNull(),
  layer: text("layer").notNull(),
  paragraph: text("paragraph").notNull(),
  hash: text("hash").notNull(),
  target_digest: text("target_digest").notNull(),
  source: text("source").notNull(),
  target: text("target").notNull(),
  detail: jsonb("detail").notNull(),
  records: jsonb("records").notNull(),
  pages: integer("pages").notNull(),
  status: text("status").notNull(),
  run_id: text("run_id").notNull(),
  found_at: bigint("found_at", { mode: "number" }).notNull(),
  updated_at: bigint("updated_at", { mode: "number" }).notNull(),
  decided_by: text("decided_by"),
  decided_at: bigint("decided_at", { mode: "number" }),
  decision: text("decision"),
  section: text("section"),
  priority: integer("priority").notNull().default(1),
  reopened_at: bigint("reopened_at", { mode: "number" }),
}, (t) => [
  primaryKey({ columns: [t.locale, t.key] }),
  index("translationCheckFindings_open").on(t.locale, t.status, t.rule_id),
  index("translationCheckFindings_by_hash").on(t.locale, t.hash),
]);

export const translationSuggestions = pgTable("translationSuggestions", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  locale: text("locale").notNull(),
  kind: text("kind").notNull(),
  slug: text("slug").notNull(),
  source_id: text("source_id").notNull(),
  field: text("field").notNull(),
  source: text("source").notNull(),
  base_target: text("base_target"),
  base_revision: integer("base_revision").notNull(),
  proposal: text("proposal").notNull(),
  note: text("note"),
  flags: jsonb("flags").notNull(),
  proposer: text("proposer").notNull(),
  status: text("status").notNull(),
  decided_by: text("decided_by"),
  decided_at: bigint("decided_at", { mode: "number" }),
  decision_reason: text("decision_reason"),
  accepted_target: text("accepted_target"),
  created_at: bigint("created_at", { mode: "number" }).notNull(),
}, (t) => [
  index("translationSuggestions_by_locale_status").on(t.locale, t.status, t.kind, t.slug),
  index("translationSuggestions_by_proposer").on(t.proposer, t.created_at),
  index("translationSuggestions_by_source").on(t.locale, t.source_id, t.status),
]);

export const translationApprovalChanges = pgTable("translationApprovalChanges", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  locale: text("locale").notNull(),
  kind: text("kind").notNull(),
  slug: text("slug").notNull(),
  source_id: text("source_id").notNull(),
  field: text("field").notNull(),
  english: text("english").notNull(),
  earlier_source: text("earlier_source").notNull(),
  earlier_target: text("earlier_target").notNull(),
  earlier_approver: text("earlier_approver").notNull(),
  next_target: text("next_target").notNull(),
  actor: text("actor").notNull(),
  revision: integer("revision").notNull(),
  glossary: jsonb("glossary").notNull(),
  created_at: bigint("created_at", { mode: "number" }).notNull(),
  seen_by: text("seen_by"),
  seen_at: bigint("seen_at", { mode: "number" }),
}, (t) => [index("translationApprovalChanges_open").on(t.locale, t.seen_at)]);

export const translationCreditNames = pgTable("translationCreditNames", {
  membership_id: text("membership_id").primaryKey().references(() => memberships._id, { onDelete: "cascade" }),
  display_name: text("display_name").notNull(),
  name_key: text("name_key").notNull(),
  locales: jsonb("locales").$type<string[]>().notNull(),
  updated_at: bigint("updated_at", { mode: "number" }).notNull(),
}, (t) => [uniqueIndex("translationCreditNames_name_key").on(t.name_key)]);

export const translationSegmentHistory = pgTable("translationSegmentHistory", {
  id: bigserial("id", { mode: "bigint" }).primaryKey(),
  locale: text("locale").notNull(),
  hash: text("hash").notNull(),
  before_state: jsonb("before_state"),
  after_state: jsonb("after_state").notNull(),
  created_at: bigint("created_at", { mode: "number" }).notNull(),
}, (t) => [index("translationSegmentHistory_by_locale").on(t.locale, t.id), index("translationSegmentHistory_by_hash").on(t.locale, t.hash, t.id)]);
