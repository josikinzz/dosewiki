import { parseArgs } from "node:util";

import { authorizeProductionWrite, createProductionWriteCommand } from "../lib/production-write-command.mjs";
import { guardTarget } from "../postgres/targetGuard";
import { DATE_REPAIR_OPERATION, dateRepairPlanDigest, planDateRepairs, type DateRepairHold, type DateRepairPlan } from "./date-repair-plan.mjs";
import { dateLocaleOf } from "./dates.mjs";

const BATCH = 200;
const SAMPLE_DEFAULT = 5;

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    locale: { type: "string", default: "all" },
    target: { type: "string" },
    "allow-remote": { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    write: { type: "boolean", default: false },
    "confirm-write": { type: "string" },
    "expected-deployment": { type: "string" },
    "confirm-plan": { type: "string" },
    samples: { type: "string", default: String(SAMPLE_DEFAULT) },
    help: { type: "boolean", default: false },
  },
});

if (values.help) {
  console.log(`Usage: translate:repair-dates --target <postgres-url> [--locale <zh-Hans|ru|all>] [--allow-remote] [--samples <n>]
Finds stored machine paragraphs shown on a public page whose date is scrambled or impossible (the same check as the
translation validator) and repairs a paragraph only when exactly one English date explains every scrambled date in it.
Each repaired date is written in the target language's date format. A paragraph is left alone, and counted as left for
retranslation, when no single English date explains it, when only part of it can be repaired, or when the repair would
add any other blocking defect. A paragraph that a person approved on any page, or that appears on a locked page, is
never touched. Only "target" changes: the model, the language digest and the segment stamp stay as they are, so no
paragraph turns stale. Each write records the old and new text in translationSegmentHistory, refreshes the localized
publication indexes and queues a cache refresh for every page showing the paragraph. Nothing calls the model.
The dry run, the default, prints counts per language, samples and a planDigest over every planned repair.
Writes additionally require DATA_BACKEND=postgres --write --confirm-write=${DATE_REPAIR_OPERATION}
--expected-deployment=<host/database> --confirm-plan=<dry-run planDigest>.`);
  process.exit(0);
}

const command = createProductionWriteCommand({
  operation: DATE_REPAIR_OPERATION,
  env: values.write ? process.env : { ...process.env, DATA_BACKEND: "postgres" },
  loadsEnvLocal: false,
});
const target = command.targetUrl;
if (!target) throw new Error("Pass --target <postgres-url> or set TARGET_POSTGRES_URL");
if (values.write) authorizeProductionWrite(command);
else guardTarget(target, values["allow-remote"]);
const write = values.write;
if (write && !/^[a-f0-9]{64}$/.test(values["confirm-plan"] ?? "")) throw new Error("Writes require --confirm-plan=<dry-run planDigest>");
const samples = Number(values.samples);
if (!Number.isInteger(samples) || samples < 0) throw new Error("--samples must be a non-negative integer");
const ALL = "all";
if (values.locale !== ALL && !dateLocaleOf(values.locale)) throw new Error(`--locale must be zh-Hans, ru or ${ALL}: only those languages have a date check`);

process.env.DATA_BACKEND = "postgres";
process.env.POSTGRES_POOLED_URL = target;
delete process.env.POSTGRES_DIRECT_URL;

const [{ getPostgresClient }, { getPublicDataReadAdapter }, { buildCoverageInventory }, { readReviewEntries }, { resolvePageNarratives }, { narrativeOverlayApplies }, live, { translationPublicationTargets }, { refreshLocalizedPublicationIndexes }, { enqueuePublications, lockPublications }, { assertDataWritesNotFrozen }] = await Promise.all([
  import("../../lib/postgres/runtime/backend"),
  import("../../lib/data/publicData.reads"),
  import("../../lib/translation/translationCoverage"),
  import("../../lib/translation/reviewStore"),
  import("../../lib/translation/narrativeIdentity"),
  import("../../lib/translation/reviewTypes"),
  import("../../lib/translation/liveTranslation"),
  import("../../lib/translation/jobWorker"),
  import("../../lib/translation/publicationIndexStore"),
  import("../../lib/postgres/publicationOutboxStore"),
  import("../../lib/runtime/dataWriteFreeze"),
]);

type Inventory = Awaited<ReturnType<typeof buildCoverageInventory>>;
type RecordRef = { kind: Inventory["records"][number]["kind"]; slug: string };
type Usage = { records: RecordRef[]; safety: boolean };

const recordKey = (record: RecordRef) => live.translationJobSlug(record.kind, record.slug);

function usagesOf(inventory: Inventory): Map<string, Usage> {
  const uses = new Map<string, Usage>();
  for (const record of inventory.records) {
    const safety = new Set(record.segments.filter((segment) => segment.contextClass === "safety").map((segment) => segment.hash));
    for (const unit of record.units) {
      const use = uses.get(unit.hash) ?? { records: [], safety: false };
      if (!use.records.some((other) => other.kind === record.kind && other.slug === record.slug)) use.records.push({ kind: record.kind, slug: record.slug });
      use.safety ||= safety.has(unit.hash);
      uses.set(unit.hash, use);
    }
  }
  return uses;
}

function recordOfContext(context: string): RecordRef | null {
  try {
    const value = JSON.parse(context) as { kind?: unknown; slug?: unknown };
    return (live.TRANSLATION_RECORD_KINDS as readonly unknown[]).includes(value.kind) && typeof value.slug === "string"
      ? { kind: value.kind as RecordRef["kind"], slug: value.slug }
      : null;
  } catch {
    return null;
  }
}

async function approvedHashes(locale: string, inventory: Inventory): Promise<Set<string>> {
  const byRecord = new Map<string, Map<string, NonNullable<Awaited<ReturnType<typeof readReviewEntries>>[number]["approved"]>>>();
  for (const entry of await readReviewEntries(locale, "narrative")) {
    if (!entry.approved) continue;
    const record = recordOfContext(entry.approved.context);
    if (!record) continue;
    const approvals = byRecord.get(recordKey(record)) ?? new Map();
    approvals.set(entry.sourceId, entry.approved);
    byRecord.set(recordKey(record), approvals);
  }
  const held = new Set<string>();
  for (const record of inventory.records) {
    const approvals = byRecord.get(recordKey(record));
    if (!approvals) continue;
    for (const resolved of resolvePageNarratives(record.kind, record.segments, approvals)) {
      if (resolved.approved && narrativeOverlayApplies(resolved.decision)) held.add(resolved.segment.hash);
    }
  }
  return held;
}

async function lockedHashes(locale: string, inventory: Inventory): Promise<{ hashes: Set<string>; available: boolean }> {
  const client = getPostgresClient();
  const [present] = await client.sql<{ present: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'translationPageReviews') AS "present"`,
  );
  if (!present?.present) return { hashes: new Set(), available: false };
  const { readLockedPages } = await import("../../lib/translation/pageReviewStore");
  const locked = new Set((await readLockedPages(locale)).map((lock) => recordKey({ kind: lock.kind as RecordRef["kind"], slug: lock.slug })));
  const hashes = new Set<string>();
  for (const record of inventory.records) {
    if (locked.has(recordKey(record))) for (const unit of record.units) hashes.add(unit.hash);
  }
  return { hashes, available: true };
}

async function storedLocales(): Promise<string[]> {
  if (values.locale !== ALL) return [values.locale];
  const rows = await getPostgresClient().sql<{ locale: string }>('SELECT DISTINCT "locale" FROM "translationSegments" ORDER BY "locale"');
  return rows.map((row) => row.locale).filter((locale) => dateLocaleOf(locale));
}

type LocalePlan = { plan: DateRepairPlan; uses: Map<string, Usage>; heldApproved: number; heldLocked: number; locksAvailable: boolean };

async function planLocale(locale: string, inventory: Inventory, uses: Map<string, Usage>): Promise<LocalePlan> {
  const shown = [...uses.keys()];
  const rows = await getPostgresClient().sql<{ hash: string; source: string; target: string }>(
    'SELECT "hash", "source", "target" FROM "translationSegments" WHERE "locale" = $1 AND "hash" = ANY($2::text[]) ORDER BY "hash"',
    [locale, shown],
  );
  const approved = await approvedHashes(locale, inventory);
  const locks = await lockedHashes(locale, inventory);
  const held = new Map<string, DateRepairHold>();
  for (const hash of locks.hashes) held.set(hash, "locked");
  for (const hash of approved) held.set(hash, "approved");
  const plan = planDateRepairs({ locale, rows, held });
  return { plan, uses, heldApproved: approved.size, heldLocked: locks.hashes.size, locksAvailable: locks.available };
}

function report({ plan, uses, locksAvailable }: LocalePlan) {
  const safety = (hashes: readonly string[]) => hashes.filter((hash) => uses.get(hash)?.safety).length;
  const left = plan.remaining.filter((entry) => entry.outcome !== "held-approved" && entry.outcome !== "held-locked");
  const pages = new Set(plan.repairs.flatMap((repair) => (uses.get(repair.hash)?.records ?? []).map(recordKey)));
  console.log(`\n== ${plan.locale}`);
  console.log(`Shown         ${plan.scanned} stored machine paragraph(s) shown on a public page`);
  console.log(`Scrambled     ${plan.defective} with a scrambled or impossible date (${safety([...plan.repairs.map((r) => r.hash), ...plan.remaining.map((r) => r.hash)])} in safety sections)`);
  console.log(`Repairable    ${plan.repairs.length} (${safety(plan.repairs.map((r) => r.hash))} in safety sections) on ${pages.size} page(s)`);
  console.log(`Held          ${plan.counts["held-approved"]} approved by a person, ${plan.counts["held-locked"]} on a locked page${locksAvailable ? "" : " (no page-lock table yet, so no page is locked)"}`);
  console.log(`Retranslate   ${left.length} left for retranslation: ${plan.counts["no-single-date"]} without a single explaining English date, ${plan.counts["partly-repairable"]} only partly repairable, ${plan.counts["new-defect"]} whose repair would add another defect`);
  for (const repair of plan.repairs.slice(0, samples)) {
    for (const edit of repair.edits) console.log(`  ${repair.hash}  ${JSON.stringify(edit.from)} -> ${JSON.stringify(edit.to)}`);
  }
  for (const entry of left.slice(0, samples)) console.log(`  ${entry.hash}  left: ${entry.outcome} ${JSON.stringify(entry.found.slice(0, 3))}`);
}

const UPDATE = `UPDATE "translationSegments" AS s SET "target" = x.t
  FROM UNNEST($2::text[], $3::text[], $4::text[]) AS x(h, f, t)
  WHERE s."locale" = $1 AND s."hash" = x.h AND s."target" = x.f
  RETURNING s."hash", s."source", s."model", s."prompt_version"`;
const HISTORY = `INSERT INTO "translationSegmentHistory" ("locale", "hash", "before_state", "after_state", "created_at")
  SELECT x.locale, x.hash, x.before, x.after, $2 FROM jsonb_to_recordset($1::jsonb) AS x(locale text, hash text, before jsonb, after jsonb)`;

async function writeLocale({ plan, uses }: LocalePlan): Promise<{ written: number; changed: number }> {
  let written = 0;
  for (let index = 0; index < plan.repairs.length; index += BATCH) {
    const batch = plan.repairs.slice(index, index + BATCH);
    const byHash = new Map(batch.map((repair) => [repair.hash, repair]));
    const publications = [...new Map(batch.flatMap((repair) => (uses.get(repair.hash)?.records ?? []))
      .flatMap((record) => translationPublicationTargets(record.kind, record.slug, plan.locale))
      .map((target) => [JSON.stringify(target), { target }])).values()];
    assertDataWritesNotFrozen("repairScrambledDates");
    const updated = await getPostgresClient().sqlTransaction(async (client) => {
      if (publications.length > 0) await lockPublications(client, publications);
      const result = await client.query(UPDATE, [plan.locale, batch.map((r) => r.hash), batch.map((r) => r.from), batch.map((r) => r.to)]);
      const rows = result.rows as Array<{ hash: string; source: string; model: string; prompt_version: string }>;
      if (rows.length === 0) return 0;
      const changes = rows.map((row) => {
        const repair = byHash.get(row.hash)!;
        const state = (text: string) => ({ source: row.source, target: text, model: row.model, promptVersion: row.prompt_version });
        return { locale: plan.locale, hash: row.hash, before: state(repair.from), after: state(repair.to) };
      });
      await client.query(HISTORY, [JSON.stringify(changes), Date.now()]);
      await refreshLocalizedPublicationIndexes(client, { segments: rows.map((row) => ({ locale: plan.locale, hash: row.hash })) });
      const touched = new Set(rows.map((row) => row.hash));
      const due = [...new Map(batch.filter((repair) => touched.has(repair.hash)).flatMap((repair) => (uses.get(repair.hash)?.records ?? []))
        .flatMap((record) => translationPublicationTargets(record.kind, record.slug, plan.locale))
        .map((target) => [JSON.stringify(target), { target }])).values()];
      if (due.length > 0) await enqueuePublications(client, due, { now: Date.now(), origin: "translation" });
      return rows.length;
    });
    written += updated;
    console.log(`  ${plan.locale}: repaired ${written} of ${plan.repairs.length}`);
  }
  return { written, changed: plan.repairs.length - written };
}

try {
  const inventory = await buildCoverageInventory(getPublicDataReadAdapter());
  const uses = usagesOf(inventory);
  const plans: LocalePlan[] = [];
  for (const locale of await storedLocales()) plans.push(await planLocale(locale, inventory, uses));
  const planDigest = dateRepairPlanDigest({ deployment: command.deploymentFingerprint, plans: plans.map((entry) => entry.plan) });
  for (const entry of plans) report(entry);
  console.log(`\n${JSON.stringify({ mode: write ? "write" : "dry-run", locales: plans.map((entry) => entry.plan.locale), repairs: plans.reduce((sum, entry) => sum + entry.plan.repairs.length, 0), planDigest })}`);
  if (write) {
    if (values["confirm-plan"] !== planDigest) {
      throw new Error("The plan changed since the dry run (a paragraph was retranslated, approved or locked, or a different target). Run the dry run again and review the new planDigest.");
    }
    for (const entry of plans) {
      const { written, changed } = await writeLocale(entry);
      console.log(`Written       ${entry.plan.locale}: ${written} paragraph(s) repaired; ${changed} changed under the run and were left alone`);
    }
  } else {
    console.log(`Dry run: to write, add DATA_BACKEND=postgres --write --confirm-write=${DATE_REPAIR_OPERATION} --expected-deployment=<deployment> --confirm-plan=${planDigest}.`);
  }
} finally {
  await getPostgresClient().end();
}
