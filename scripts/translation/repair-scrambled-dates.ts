import { parseArgs } from "node:util";

import { authorizeProductionWrite, createProductionWriteCommand } from "../lib/production-write-command.mjs";
import { guardTarget } from "../postgres/targetGuard";
import {
  DATE_REPAIR_OPERATION,
  DATE_RETRANSLATE_OPERATION,
  dateRepairPlanDigest,
  dateRetranslatePlanDigest,
  planDateRepairs,
  retranslationCandidates,
  type DateRepairHold,
  type DateRepairPlan,
  type DateRetranslatePlan,
} from "./date-repair-plan.mjs";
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
    retranslate: { type: "boolean", default: false },
    "allow-low-balance": { type: "boolean", default: false },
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
--expected-deployment=<host/database> --confirm-plan=<dry-run planDigest>.

  --retranslate selects the paragraphs left for retranslation instead (no single explaining English date, only partly
repairable, or a repair that would add another defect), never one a person approved or one on a locked page. It marks
exactly those stored machine paragraphs out of date and queues the pages that show them in one bulk run per language.
The worker sends those paragraphs to the model with their dates protected as {{DWDATE...}} tokens, and in the same jobs
it also sends every other paragraph on those pages that is already missing or out of date. Its dry run prints both
counts, a cost estimate over everything that will be sent and the provider balance, binds the planDigest to the exact
set of paragraphs that will be sent, and refuses to queue on a low or unreadable balance unless --allow-low-balance is
given. Its writes require --write --confirm-write=${DATE_RETRANSLATE_OPERATION}
--expected-deployment=<host/database> --confirm-plan=<its dry-run planDigest>, plus OPENROUTER_API_KEY for the balance.`);
  process.exit(0);
}

const retranslate = values.retranslate;
const command = createProductionWriteCommand({
  operation: retranslate ? DATE_RETRANSLATE_OPERATION : DATE_REPAIR_OPERATION,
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

const [{ getPostgresClient }, { getPublicDataReadAdapter }, { buildCoverageInventory }, { approvedParagraphHashes }, live, { translationPublicationTargets }, { refreshLocalizedPublicationIndexes }, { enqueuePublications, lockPublications }, { assertDataWritesNotFrozen }, { applyReapply }, { checkSpend }, { countSegmentsToSend }, { formatUsd, PRICES_CHECKED_ON }] = await Promise.all([
  import("../../lib/postgres/runtime/backend"),
  import("../../lib/data/publicData.reads"),
  import("../../lib/translation/translationCoverage"),
  import("./approved-paragraphs"),
  import("../../lib/translation/liveTranslation"),
  import("../../lib/translation/jobWorker"),
  import("../../lib/translation/publicationIndexStore"),
  import("../../lib/postgres/publicationOutboxStore"),
  import("../../lib/runtime/dataWriteFreeze"),
  import("../../lib/translation/reapply"),
  import("../../lib/translation/translationSpend"),
  import("../../lib/translation/segmentDemand"),
  import("./model-pricing.mjs"),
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

type LocalePlan = { plan: DateRepairPlan; uses: Map<string, Usage>; targets: Map<string, string>; sources: Map<string, string>; heldApproved: number; heldLocked: number; locksAvailable: boolean };

async function planLocale(locale: string, inventory: Inventory, uses: Map<string, Usage>): Promise<LocalePlan> {
  const shown = [...uses.keys()];
  const rows = await getPostgresClient().sql<{ hash: string; source: string; target: string }>(
    'SELECT "hash", "source", "target" FROM "translationSegments" WHERE "locale" = $1 AND "hash" = ANY($2::text[]) ORDER BY "hash"',
    [locale, shown],
  );
  const approved = await approvedParagraphHashes(locale, inventory);
  const locks = await lockedHashes(locale, inventory);
  const held = new Map<string, DateRepairHold>();
  for (const hash of locks.hashes) held.set(hash, "locked");
  for (const hash of approved) held.set(hash, "approved");
  const plan = planDateRepairs({ locale, rows, held });
  return {
    plan, uses, heldApproved: approved.size, heldLocked: locks.hashes.size, locksAvailable: locks.available,
    targets: new Map(rows.map((row) => [row.hash, row.target])), sources: new Map(rows.map((row) => [row.hash, row.source])),
  };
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

const UPDATE = `UPDATE "translationSegments" AS s SET "target" = x.t, "created_at" = $5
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
      const now = Date.now();
      const result = await client.query(UPDATE, [plan.locale, batch.map((r) => r.hash), batch.map((r) => r.from), batch.map((r) => r.to), now]);
      const rows = result.rows as Array<{ hash: string; source: string; model: string; prompt_version: string }>;
      if (rows.length === 0) return 0;
      const changes = rows.map((row) => {
        const repair = byHash.get(row.hash)!;
        const state = (text: string) => ({ source: row.source, target: text, model: row.model, promptVersion: row.prompt_version });
        return { locale: plan.locale, hash: row.hash, before: state(repair.from), after: state(repair.to) };
      });
      await client.query(HISTORY, [JSON.stringify(changes), now]);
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

type RetranslatePlan = DateRetranslatePlan & { safety: number; countedFrom: string };

async function retranslatePlanOf({ plan, uses, targets }: LocalePlan): Promise<RetranslatePlan> {
  const paragraphs = retranslationCandidates(plan).map((entry) => ({ hash: entry.hash, target: targets.get(entry.hash) ?? "" }));
  const records = [...new Set(paragraphs.flatMap((entry) => (uses.get(entry.hash)?.records ?? []).map(recordKey)))].sort();
  const base = { locale: plan.locale, paragraphs, records, safety: paragraphs.filter((entry) => uses.get(entry.hash)?.safety).length };
  if (records.length === 0) return { ...base, sent: [], countedFrom: "re-apply plan" };
  const demand = await countSegmentsToSend({
    reads: getPublicDataReadAdapter(), context: await live.loadTranslationContext(plan.locale), kinds: live.TRANSLATION_RECORD_KINDS,
    slugs: records, outdated: records, alsoDue: paragraphs.map((entry) => entry.hash), lockedPages: "skip", forced: false, listDue: true,
  });
  return { ...base, sent: demand.dueHashes ?? [], countedFrom: demand.countedFrom };
}

async function retranslateMain(plans: LocalePlan[]) {
  const retranslations: RetranslatePlan[] = [];
  for (const entry of plans) retranslations.push(await retranslatePlanOf(entry));
  const planDigest = dateRetranslatePlanDigest({ deployment: command.deploymentFingerprint, plans: retranslations });
  const total = retranslations.reduce((sum, entry) => sum + entry.paragraphs.length, 0);
  const sent = retranslations.reduce((sum, entry) => sum + entry.sent.length, 0);
  const check = await checkSpend({
    model: live.TRANSLATION_MODEL,
    demand: { machine: sent, due: sent, countedFrom: "record links" },
    apiKey: process.env.OPENROUTER_API_KEY,
    allowLowBalance: values["allow-low-balance"],
  });
  for (const entry of retranslations) {
    const byOutcome = new Map(plans.find((candidate) => candidate.plan.locale === entry.locale)!.plan.remaining.map((item) => [item.hash, item.outcome]));
    const dated = new Set(entry.paragraphs.map((paragraph) => paragraph.hash));
    const missing = entry.paragraphs.filter((paragraph) => !entry.sent.includes(paragraph.hash)).length;
    console.log(`\n== ${entry.locale}`);
    console.log(`Retranslate   ${entry.paragraphs.length} paragraph(s) with a scrambled date (${entry.safety} in safety sections) on ${entry.records.length} page(s)`);
    console.log(`Also due      ${entry.sent.filter((hash) => !dated.has(hash)).length} other paragraph(s) already missing or out of date on those pages, which the worker sends in the same jobs`);
    console.log(`Sent          ${entry.sent.length} paragraph(s) in all (counted from the ${entry.countedFrom}; approved paragraphs and locked pages not counted)${missing > 0 ? `; ${missing} scrambled-date paragraph(s) not counted as sendable` : ""}`);
    for (const paragraph of entry.paragraphs.slice(0, samples)) console.log(`  ${paragraph.hash}  ${byOutcome.get(paragraph.hash)}`);
  }
  const balance = check.balance?.availableUsd ?? null;
  console.log(`\nEstimate      ${sent} paragraph(s) sent (${total} with a scrambled date, ${sent - total} other due), about ${formatUsd(check.estimate.costUsd)} at ${live.TRANSLATION_MODEL} list prices checked ${PRICES_CHECKED_ON} (${Math.round(check.estimate.perSegment.prompt)} prompt + ${Math.round(check.estimate.perSegment.completion)} completion tokens per paragraph, ${check.estimate.perSegment.source})`);
  console.log(`Balance       ${balance === null ? "could not be read" : formatUsd(balance)}: ${check.balance ? check.decision.reason : "OPENROUTER_API_KEY is not set, so the provider balance cannot be read"}`);
  console.log(`\n${JSON.stringify({ mode: write ? "write" : "dry-run", operation: DATE_RETRANSLATE_OPERATION, locales: retranslations.map((entry) => entry.locale), paragraphs: total, alsoDue: sent - total, sent, pages: retranslations.reduce((sum, entry) => sum + entry.records.length, 0), estimateUsd: check.estimate.costUsd, balanceAllowed: check.decision.allowed, planDigest })}`);
  if (!write) {
    console.log(`Dry run: to queue, add DATA_BACKEND=postgres --write --confirm-write=${DATE_RETRANSLATE_OPERATION} --expected-deployment=<deployment> --confirm-plan=${planDigest}${check.decision.allowed ? "" : " (and add credits, or pass --allow-low-balance)"}.`);
    return;
  }
  if (values["confirm-plan"] !== planDigest) {
    throw new Error("The plan changed since the dry run (a paragraph was retranslated, repaired, approved or locked, a page changed, or the set of other due paragraphs on those pages changed). Run the dry run again and review the new planDigest.");
  }
  if (!check.decision.allowed) throw new Error(`Not queued: ${check.decision.reason}. Add credits, or pass --allow-low-balance.`);
  if (check.overridden) console.warn(`Queueing with the balance override: ${check.decision.reason}`);
  for (const entry of retranslations) {
    if (entry.paragraphs.length === 0) continue;
    assertDataWritesNotFrozen(DATE_RETRANSLATE_OPERATION);
    const outcome = await applyReapply(entry.locale, { records: [...entry.records], hashes: entry.paragraphs.map((paragraph) => paragraph.hash), skippedLocked: [], includeLocked: false, heldForLocked: 0 });
    console.log(`Queued        ${entry.locale}: marked ${outcome.segments} paragraph(s) out of date, queued ${outcome.pages} page(s) in run ${outcome.runId ?? "none"}; ${outcome.skippedLocked} locked page(s) left out`);
  }
}

async function repairMain(plans: LocalePlan[]) {
  const planDigest = dateRepairPlanDigest({ deployment: command.deploymentFingerprint, plans: plans.map((entry) => entry.plan) });
  for (const entry of plans) report(entry);
  console.log(`\n${JSON.stringify({ mode: write ? "write" : "dry-run", locales: plans.map((entry) => entry.plan.locale), repairs: plans.reduce((sum, entry) => sum + entry.plan.repairs.length, 0), planDigest })}`);
  if (!write) {
    console.log(`Dry run: to write, add DATA_BACKEND=postgres --write --confirm-write=${DATE_REPAIR_OPERATION} --expected-deployment=<deployment> --confirm-plan=${planDigest}.`);
    return;
  }
  if (values["confirm-plan"] !== planDigest) {
    throw new Error("The plan changed since the dry run (a paragraph was retranslated, approved or locked, or a different target). Run the dry run again and review the new planDigest.");
  }
  for (const entry of plans) {
    const { written, changed } = await writeLocale(entry);
    console.log(`Written       ${entry.plan.locale}: ${written} paragraph(s) repaired; ${changed} changed under the run and were left alone`);
  }
}

try {
  const inventory = await buildCoverageInventory(getPublicDataReadAdapter());
  const uses = usagesOf(inventory);
  const plans: LocalePlan[] = [];
  for (const locale of await storedLocales()) plans.push(await planLocale(locale, inventory, uses));
  await (retranslate ? retranslateMain(plans) : repairMain(plans));
} finally {
  await getPostgresClient().end();
}
