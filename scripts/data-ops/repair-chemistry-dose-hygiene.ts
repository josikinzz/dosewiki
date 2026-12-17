import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import * as OCL from "openchemlib";

import type { FunctionArgs } from "../../lib/postgres/runtime/api.ts";
import { api } from "../../lib/postgres/runtime/api.ts";
import { contentHash } from "../../lib/proposals/contentHash";
import { assertDataWritesNotFrozen } from "../../lib/runtime/dataWriteFreeze.ts";
import { validateArticleChange } from "../../server/lib/articleLifecycleValidation";
import { getArticleValueByPath, setArticleValueByPath } from "../../src/data/schema/fieldPath";
import { createDataClient, type DataClient } from "../lib/data-client.ts";
import { updateAuditLog, writeAuditLog } from "../lib/data-ops-audit.mjs";
import { getFlagValue } from "../lib/data-ops-run-context.mjs";
import { drainDataPageQuery } from "../lib/data-pagination.mjs";
import {
  authorizeProductionWrite,
  createProductionWriteCommand,
  printProductionWriteCommand,
  requireProductionWriteCredential,
} from "../lib/production-write-command.mjs";
import {
  createFormulaComputer,
  planHygiene,
  type HygieneArticle,
  type HygieneEdit,
  type HygienePlan,
  type OclLike,
} from "./chemistry-dose-hygiene.ts";

export const OPERATION = "repair-chemistry-dose-hygiene";
const REPAIR_KINDS = ["formula", "unit"] as const;

type Logger = Pick<Console, "log">;
type LifecycleClient = Pick<DataClient, "mutation" | "query">;
type WriteArgs = FunctionArgs<typeof api.articleLifecycle.write>;

export type RepairOptions = {
  slugs: string[] | null;
  repairs: { formula: boolean; units: boolean };
  inputPath: string | null;
};

export function parseRepairOptions(argv: string[]): RepairOptions {
  const slugValues = argv
    .filter((arg) => arg.startsWith("--slug="))
    .flatMap((arg) => arg.slice("--slug=".length).split(","))
    .map((slug) => slug.trim())
    .filter(Boolean);
  const only = getFlagValue(argv, "--only");
  const kinds = only ? only.split(",").map((kind) => kind.trim()).filter(Boolean) : [...REPAIR_KINDS];
  const unknown = kinds.filter((kind) => !(REPAIR_KINDS as readonly string[]).includes(kind));
  if (unknown.length > 0) throw new Error(`--only accepts ${REPAIR_KINDS.join(", ")}; got ${unknown.join(", ")}.`);
  const inputPath = getFlagValue(argv, "--input");
  return {
    slugs: slugValues.length > 0 ? [...new Set(slugValues)] : null,
    repairs: { formula: kinds.includes("formula"), units: kinds.includes("unit") },
    inputPath: inputPath ? inputPath.trim() : null,
  };
}

const computeFormula = createFormulaComputer(OCL as unknown as OclLike);

function structureKey(smiles: string): string | null {
  if (smiles.includes(".")) return null;
  try {
    return OCL.Molecule.fromSmiles(smiles).getIDCode();
  } catch {
    return null;
  }
}

export function buildPlan(articles: HygieneArticle[], options: RepairOptions): HygienePlan {
  return planHygiene(articles, { computeFormula, structureKey, repairs: options.repairs });
}

function readInputArticles(path: string): HygieneArticle[] {
  const parsed = JSON.parse(readFileSync(resolve(process.cwd(), path), "utf8"));
  const list = Array.isArray(parsed) ? parsed : parsed?.articles;
  if (!Array.isArray(list)) throw new Error(`${path} must hold an array of articles or { "articles": [...] }.`);
  return list;
}

function filterSlugs<T extends { slug?: string }>(articles: T[], slugs: string[] | null): T[] {
  if (!slugs) return articles;
  const wanted = new Set(slugs);
  return articles.filter((article) => article.slug && wanted.has(article.slug));
}

function section(logger: Logger, title: string, lines: string[]): void {
  logger.log(`\n== ${title} (${lines.length})`);
  for (const line of lines) logger.log(`  ${line}`);
}

export function printPlan(plan: HygienePlan, logger: Logger): void {
  const reviewed = new Set(plan.reviewedSlugs);
  const mark = (slug: string) => (reviewed.has(slug) ? `${slug} [reviewed]` : slug);
  const formulaEdits = plan.edits.filter((edit) => edit.kind === "formula");
  const unitEdits = plan.edits.filter((edit) => edit.kind === "unit");
  section(logger, "REPAIR molecular formula from SMILES", formulaEdits.map((edit) => `${mark(edit.slug)} (${edit.reason}): ${JSON.stringify(edit.before)} -> ${JSON.stringify(edit.after)}`));
  section(logger, "REPAIR unit spelling within one route", unitEdits.map((edit) => `${mark(edit.slug)} ${edit.path}: ${JSON.stringify(edit.before)} -> ${JSON.stringify(edit.after)} (${edit.reason})`));
  section(logger, "AUDIT formula needs a human", plan.formulaReviews.map((item) => `${mark(item.slug)}: ${JSON.stringify(item.current)} vs SMILES ${item.computed ?? "(not computed)"}: ${item.reason}`));
  section(logger, "AUDIT mixed units needing a magnitude decision (never auto-converted)", plan.mixedUnits.map((item) => `${mark(item.slug)} ${item.route}: ${item.units.map((unit) => JSON.stringify(unit)).join(", ")}: ${item.reason}`));
  section(logger, "AUDIT dose tiers out of order", plan.tierOrder.map((item) => `${mark(item.slug)} ${item.route}: ${item.detail}${item.unitsDiffer ? " (units differ; compared after mass conversion)" : ""}`));
  section(logger, "AUDIT binding-table artifacts", plan.binding.map((item) => `${mark(item.slug)} ${item.kind}: ${item.detail}`));
  section(logger, "AUDIT potency and curated route flags", plan.potency.map((item) => `${mark(item.slug)} ${item.route} ${item.kind}: ${item.detail}`));
  section(logger, "AUDIT pages sharing one structure", plan.sharedStructures.map((item) => item.slugs.map(mark).join(" = ")));
  const slugs = new Set(plan.edits.map((edit) => edit.slug));
  logger.log(`\nRepairs: ${plan.edits.length} edit(s) across ${slugs.size} article(s). Audit rows are reported only and never written.`);
}

function groupBySlug(edits: HygieneEdit[]): Map<string, HygieneEdit[]> {
  const bySlug = new Map<string, HygieneEdit[]>();
  for (const edit of edits) bySlug.set(edit.slug, [...(bySlug.get(edit.slug) ?? []), edit]);
  return bySlug;
}

export function applyEdits<T extends Record<string, unknown>>(article: T, edits: HygieneEdit[]): T {
  let next = article;
  for (const edit of edits) {
    if (!isDeepStrictEqual(getArticleValueByPath(next, edit.path), edit.before)) {
      throw new Error(`Stale plan for ${edit.slug}: ${edit.path} no longer holds ${JSON.stringify(edit.before)}. Re-run the dry run.`);
    }
    next = setArticleValueByPath(next, edit.path, edit.after);
  }
  if (!isDeepStrictEqual(next.editorial_review, article.editorial_review)) {
    throw new Error(`Refusing ${edits[0]?.slug}: a hygiene repair may not change editorial_review.`);
  }
  return next;
}

function summaryFor(edits: HygieneEdit[]): string {
  const parts: string[] = [];
  if (edits.some((edit) => edit.kind === "formula")) parts.push("recompute molecular formula from SMILES");
  if (edits.some((edit) => edit.kind === "unit")) parts.push("use one unit spelling per dose route");
  return `Data hygiene: ${parts.join("; ")}.`;
}

type RunDependencies = {
  env?: NodeJS.ProcessEnv;
  logger?: Logger;
  createClient?: (url: string, allowRemote: boolean, env: NodeJS.ProcessEnv) => LifecycleClient;
  writeAudit?: typeof writeAuditLog;
  updateAudit?: typeof updateAuditLog;
};

async function readArticles(client: LifecycleClient, slugs: string[] | null): Promise<HygieneArticle[]> {
  const lookup = slugs
    ? slugs.map((slug) => ({ slug }))
    : await drainDataPageQuery({ client, query: api.substanceIndex.getLookupPage });
  const articles: HygieneArticle[] = [];
  for (const item of lookup) {
    if (!item?.slug) continue;
    const article = await client.query(api.substanceIndex.getBySlug, { slug: item.slug });
    if (article) articles.push(article as HygieneArticle);
  }
  return articles;
}

export async function runRepairChemistryDoseHygiene(
  argv: string[],
  {
    env = process.env,
    logger = console,
    createClient = (url, allowRemote, clientEnv) => createDataClient({ target: url, allowRemote, argv: [], env: clientEnv }).client,
    writeAudit = writeAuditLog,
    updateAudit = updateAuditLog,
  }: RunDependencies = {},
): Promise<{ plan: HygienePlan; wrote: number; auditLogPath?: string }> {
  const options = parseRepairOptions(argv);
  const command = createProductionWriteCommand({ operation: OPERATION, argv, env });
  printProductionWriteCommand(command, { logger });

  if (command.writeRequested) {
    authorizeProductionWrite(command, { env });
    if (options.inputPath) throw new Error("--input plans from a local file and cannot be combined with --write; writes re-read the target.");
  }

  if (!command.writeRequested) {
    let articles: HygieneArticle[];
    if (options.inputPath) {
      articles = filterSlugs(readInputArticles(options.inputPath), options.slugs);
      logger.log(`Read ${articles.length} article(s) from ${options.inputPath} (offline, no database connection).`);
    } else {
      if (!command.targetUrl) {
        throw new Error("Dry run needs --input=<articles.json> for an offline plan, or an explicit --target / TARGET_POSTGRES_URL (remote reads also need --allow-remote and POSTGRES_IMPORT_CONFIRM).");
      }
      const client = createClient(command.targetUrl, command.allowRemote, env);
      articles = await readArticles(client, options.slugs);
      logger.log(`Read ${articles.length} article(s) from ${command.deploymentFingerprint}.`);
    }
    const plan = buildPlan(articles, options);
    printPlan(plan, logger);
    logger.log(`\nDry run only. To apply the repairs: --write --confirm-write=${OPERATION} --expected-deployment=${command.deploymentFingerprint ?? "<host/database>"} with an explicit target.`);
    return { plan, wrote: 0 };
  }

  const client = createClient(command.targetUrl, command.allowRemote, env);
  const token = requireProductionWriteCredential("editorArticleWrite", { env });
  const plan = buildPlan(await readArticles(client, options.slugs), options);
  printPlan(plan, logger);
  const bySlug = groupBySlug(plan.edits);
  if (bySlug.size === 0) {
    logger.log("\nNothing to write.");
    return { plan, wrote: 0 };
  }

  const operations: Array<Omit<WriteArgs, "apiKey" | "actorEmail">> = [];
  for (const [slug, edits] of bySlug) {
    const latest = await client.query(api.articleLifecycle.get, { apiKey: token.token, slug });
    const article = latest.article as Record<string, unknown>;
    const baseHash = latest.baseHash;
    const replanned = buildPlan([article as HygieneArticle], options).edits;
    if (!isDeepStrictEqual(replanned, edits)) {
      throw new Error(`Stale plan for ${slug}: the editable revision plans different repairs than the published read. Re-run the dry run.`);
    }
    const proposed = applyEdits(article, edits);
    validateArticleChange(article as never, proposed);
    const request = { slug, baseHash, article: proposed as WriteArgs["article"], summary: summaryFor(edits) };
    operations.push({ ...request, action: "publish", changeId: `${OPERATION}:${contentHash(request)}` });
  }

  const audit = writeAudit({
    operation: OPERATION,
    intent: "editorArticleWrite",
    slug: OPERATION,
    mutations: [...bySlug].map(([slug, edits]) => ({ slug, action: "publish", edits })),
    repoRoot: command.repoRoot,
  });
  const results: unknown[] = [];
  try {
    updateAudit(audit.path, { status: "applying", operations });
    for (const operation of operations) {
      assertDataWritesNotFrozen(OPERATION, env);
      results.push(await client.mutation(api.articleLifecycle.write, { ...operation, apiKey: token.token }));
    }
    updateAudit(audit.path, { status: "completed", results });
  } catch (error) {
    updateAudit(audit.path, {
      status: "failed",
      completedArticles: results.length,
      results,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
  logger.log(`\nApplied ${plan.edits.length} edit(s) to ${results.length} article(s). Audit log: ${audit.path}`);
  return { plan, wrote: results.length, auditLogPath: audit.path };
}

const isDirectExecution = process.argv[1]?.endsWith("repair-chemistry-dose-hygiene.ts") ?? false;
if (isDirectExecution) {
  runRepairChemistryDoseHygiene(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
