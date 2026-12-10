#!/usr/bin/env node

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

import { createDataClient } from "../lib/data-client.ts";
import { verifyReferenceIdentity } from "../../lib/citations/referenceIdentityVerification.mjs";
import { api } from "../../lib/postgres/runtime/api.ts";
import {
  assertDataOpsWriteAllowed,
  backupBeforeWrite,
  createDataOpsRunContext,
  printDataOpsRunContext,
  requireAdminIntentToken,
  requireTargetUrl,
} from "../lib/data-ops-run-context.mjs";
import { updateAuditLog, writeAuditLog } from "../lib/data-ops-audit.mjs";
import {
  buildRepairPlan,
  loadArticleRecord,
  printRepairPlan,
  repairEntryLabel,
  validateRepairManifest,
  verifyRepairedReferences,
} from "./repair-references-lib.mjs";
import { requestArticleRevalidation } from "./verdict-apply.mjs";

const OPERATION = "repair article references";
const CONFIRMATION_FLAG = "--confirm-reference-repair";
const DEFAULT_REVALIDATE_BASE_URL = "https://dev.dose.wiki";
const SUMMARY_MAX_LENGTH = 500;

function flagValue(argv, name) {
  const inline = argv.find((entry) => entry.startsWith(`${name}=`));
  if (inline) return inline.slice(name.length + 1).trim() || null;
  const index = argv.indexOf(name);
  if (index !== -1 && index + 1 < argv.length && !argv[index + 1].startsWith("--")) {
    return argv[index + 1].trim() || null;
  }
  return null;
}

function stripDataMetadata(article) {
  const { _id: _ignoredId, _creationTime: _ignoredTime, ...clean } = article;
  return clean;
}

export function repairChangeId({ plan, baseHash }) {
  const digest = createHash("sha256")
    .update(JSON.stringify({
      batchId: plan.batchId,
      slug: plan.slug,
      baseHash,
      operations: plan.operations.filter((entry) => entry.status === "apply").map((entry) => ({
        action: entry.action,
        referenceId: entry.referenceId ?? undefined,
        fieldPath: entry.fieldPath,
        legacyField: entry.legacyField,
        changes: entry.changes,
      })),
    }))
    .digest("hex");
  return `reference-repair:${digest.slice(0, 48)}`;
}

export function repairSummary(plan) {
  const applied = plan.operations.filter((entry) => entry.status === "apply");
  const actions = [...new Set(applied.map((entry) => entry.action.replace(/_/g, " ")))].join(", ");
  const ids = applied.map(repairEntryLabel).join("; ");
  const summary = `Reference repair (${actions}): ${ids}`;
  return summary.length > SUMMARY_MAX_LENGTH ? `${summary.slice(0, SUMMARY_MAX_LENGTH - 3)}...` : summary;
}

export function receiptPathFor(manifestPath, slug) {
  return resolve(dirname(manifestPath), `${basename(manifestPath, ".json")}.${slug}.receipt.json`);
}

export async function verifyPublicReferences({ slug, plan, publicBaseUrl, fetchImpl = fetch }) {
  const url = `${publicBaseUrl.replace(/\/+$/, "")}/api/v1/substances/${encodeURIComponent(slug)}`;
  try {
    const response = await fetchImpl(url, { headers: { Accept: "application/json" } });
    if (!response.ok) return { ok: false, url, error: `public_fetch_http_${response.status}` };
    const payload = await response.json();
    return { url, ...verifyRepairedReferences({ plan, article: payload?.data }) };
  } catch (error) {
    return { ok: false, url, error: `public_fetch_unreachable: ${error?.message ?? error}` };
  }
}

export async function main(argv = process.argv.slice(2), {
  env = process.env,
  startDir = process.cwd(),
  verifyIdentity = null,
  fetchImpl = globalThis.fetch,
  createClient = (target) => createDataClient({ target }).client,
  log = console.log,
  warn = console.warn,
} = {}) {
  const slug = flagValue(argv, "--slug");
  if (!slug) throw new Error("--slug <slug> is required.");
  const manifestFile = flagValue(argv, "--manifest-file");
  if (!manifestFile) throw new Error("--manifest-file <path> is required.");
  const write = argv.includes("--write");
  if (write && argv.includes("--dry-run")) throw new Error("Use either --dry-run or --write, not both.");
  const articleFile = flagValue(argv, "--article-file");
  if (write && articleFile) {
    throw new Error("--article-file is a dry-run preview aid; it is never valid with --write.");
  }
  const manifestPath = resolve(startDir, manifestFile);

  const runContext = createDataOpsRunContext({
    operation: OPERATION,
    intent: "citation-reference-repair",
    argv,
    env,
    startDir,
    sourceUrlKeys: [],
    dryRunFlag: "--dry-run",
    executeFlag: "--write",
    requiresExecute: true,
    confirmationFlag: CONFIRMATION_FLAG,
    selectedTables: ["substanceIndex", "articleRevisions", "citationEvidence", "changelog"],
    localArtifacts: [manifestPath],
    destructive: true,
    loadsEnvLocal: !articleFile,
  });
  if (!write) {
    runContext.dryRun = true;
    runContext.writeEnabled = false;
  }
  if (write) assertDataOpsWriteAllowed(runContext);

  if (!existsSync(manifestPath)) throw new Error(`Missing repair manifest: ${manifestPath}`);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const errors = validateRepairManifest(manifest);
  if (errors.length > 0) {
    throw new Error(`Repair manifest failed validation (${errors.length} error(s)):\n  ${errors.join("\n  ")}`);
  }
  const identity = verifyIdentity ?? verifyReferenceIdentity;

  let client = null;
  let article;
  let baseHash = null;
  let source;
  let writeToken = null;
  let revalidateToken = null;
  if (articleFile) {
    const articlePath = resolve(startDir, articleFile);
    if (!existsSync(articlePath)) throw new Error(`Missing article file: ${articlePath}`);
    ({ article, source } = loadArticleRecord(JSON.parse(readFileSync(articlePath, "utf8")), slug));
  } else {
    const targetUrl = requireTargetUrl(runContext, "Postgres reference repair target URL");
    client = createClient(targetUrl);
    source = "postgres";
    if (write) {
      writeToken = requireAdminIntentToken("editorArticleWrite", { env });
      revalidateToken = requireAdminIntentToken("articleRevalidate", { env, allowLegacy: false });
      const loaded = await client.query(api.articleLifecycle.get, { apiKey: writeToken.token, slug });
      article = loaded?.article ?? null;
      baseHash = loaded?.baseHash ?? null;
      if (!baseHash) throw new Error(`The editor read of ${slug} returned no revision hash; refusing to write.`);
    } else {
      const row = await client.query(api.substanceIndex.getBySlug, { slug });
      article = row ? stripDataMetadata(row) : null;
    }
  }
  if (!article) throw new Error(`No article found for slug: ${slug}`);
  if (article.slug && article.slug !== slug) {
    throw new Error(`The loaded article has slug ${article.slug}, not ${slug}.`);
  }

  const plan = await buildRepairPlan({ article, manifest, slug, verifyIdentity: identity, fetchImpl });
  printRepairPlan(plan, { log, source });
  if (source === "public-api") {
    log("NOTE: previewed against a public API record; a write always replans against the live editor record.");
  }
  if (!write) {
    log(
      `No writes performed. Re-run with --write ${CONFIRMATION_FLAG} --confirm-write=${runContext.operationName} `
        + "--expected-deployment=<host>/<database> to publish this repair.",
    );
    return { plan, written: false };
  }
  if (!plan.changed) {
    log(`Every operation for ${slug} is already applied; nothing to write.`);
    return { plan, written: false };
  }

  assertDataOpsWriteAllowed(runContext);
  printDataOpsRunContext(runContext, { logger: { log } });
  const changeId = repairChangeId({ plan, baseHash });
  const { path: auditLogPath } = writeAuditLog({
    operation: "citation-reference-repair",
    intent: "editorArticleWrite",
    slug,
    mutations: plan.operations
      .filter((entry) => entry.status === "apply")
      .map((entry) => ({
        action: entry.action,
        referenceId: entry.referenceId,
        resolvedReferenceId: entry.resolvedReferenceId,
        ...(entry.fieldPath ? { fieldPath: entry.fieldPath } : {}),
        ...(entry.legacyField ? { legacyField: entry.legacyField, legacyUrl: entry.legacyUrl } : {}),
        fields: [...new Set(entry.changes.map((change) => change.field))],
      })),
    repoRoot: runContext.repoRoot,
  });
  const { path: backupPath, documentCount } = await backupBeforeWrite({
    sourceClient: client,
    queryAll: async () => [{ slug, baseHash, article }],
    label: `reference-repair-${slug}`,
    repoRoot: runContext.repoRoot,
  });

  const writeResult = await client.mutation(api.articleLifecycle.write, {
    apiKey: writeToken.token,
    action: "publish",
    slug,
    baseHash,
    changeId,
    article: plan.articleAfter,
    summary: repairSummary(plan),
  });
  if (!writeResult?.revisionId) {
    updateAuditLog(auditLogPath, { status: "failed", backupPath, result: writeResult ?? null });
    throw new Error(`The repair publish for ${slug} returned no revision: ${JSON.stringify(writeResult)}`);
  }
  const stored = verifyRepairedReferences({ plan, article: writeResult.article });
  if (!stored.ok) {
    warn(`WARNING: the stored article differs from the plan: ${JSON.stringify(stored.checks.filter((check) => !check.ok))}`);
  }

  const revalidateBaseUrl = flagValue(argv, "--revalidate-url") || env.DOSEWIKI_REVALIDATE_URL?.trim() || DEFAULT_REVALIDATE_BASE_URL;
  const revalidation = await requestArticleRevalidation({ slug, revalidateBaseUrl, token: revalidateToken.token, fetchImpl });
  if (!revalidation.ok) {
    warn(`WARNING: revalidation failed for ${slug} (${revalidation.error}); the public page refreshes on the next ISR window.`);
  }
  const verifyPublicBaseUrl = flagValue(argv, "--verify-public-url");
  const publicVerification = verifyPublicBaseUrl
    ? await verifyPublicReferences({ slug, plan, publicBaseUrl: verifyPublicBaseUrl, fetchImpl })
    : null;
  if (publicVerification && !publicVerification.ok) {
    warn(`WARNING: public verification failed for ${slug}: ${publicVerification.error ?? JSON.stringify(publicVerification.checks)}`);
  }

  const receiptPath = receiptPathFor(manifestPath, slug);
  const receipt = {
    batchId: plan.batchId,
    slug,
    appliedAt: new Date().toISOString(),
    deployment: runContext.deploymentFingerprint,
    manifestPath,
    changeId,
    baseHash,
    revisionId: writeResult.revisionId,
    resultBaseHash: writeResult.baseHash ?? null,
    referenceIdRemap: plan.referenceIdRemap,
    deduplicatedReferenceIds: plan.deduplicatedReferenceIds,
    removedReferenceIds: plan.removedReferenceIds,
    proseFieldsEdited: plan.proseFieldsEdited,
    legacyCitationsPruned: plan.legacyCitationsPruned,
    evidenceMarkedForReview: plan.reviewReferenceIds,
    operations: plan.operations.map((entry) => ({
      position: entry.position,
      action: entry.action,
      referenceId: entry.referenceId,
      resolvedReferenceId: entry.resolvedReferenceId,
      ...(entry.fieldPath ? { fieldPath: entry.fieldPath } : {}),
      ...(entry.legacyField ? { legacyField: entry.legacyField, legacyUrl: entry.legacyUrl } : {}),
      ...(entry.droppedFields?.length ? { droppedFields: entry.droppedFields } : {}),
      ...(entry.split ? { split: entry.split } : {}),
      status: entry.status,
      changes: entry.changes,
      markers: entry.markers,
      collapsedMarkers: entry.collapsed,
      identity: entry.identity ? { status: entry.identity.status, findings: entry.identity.findings } : null,
      ...(entry.identities
        ? {
          identities: entry.identities.map(({ referenceId, identity }) => ({
            referenceId,
            status: identity?.status ?? "not_checked",
            findings: identity?.findings ?? [],
          })),
        }
        : {}),
      mergedIdentity: entry.mergedIdentity
        ? { status: entry.mergedIdentity.status, findings: entry.mergedIdentity.findings, title: entry.mergedTitle }
        : null,
    })),
    storedCheck: stored,
    revalidation,
    ...(publicVerification ? { publicVerification } : {}),
    backupPath,
    auditLogPath,
  };
  writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);
  updateAuditLog(auditLogPath, { status: "completed", backupPath, receiptPath, revisionId: writeResult.revisionId });

  log(`Applied ${plan.totals.apply} repair operation(s) to ${slug} on ${runContext.deploymentFingerprint} as revision ${writeResult.revisionId}.`);
  log(revalidation.ok ? `Revalidated ${revalidation.paths.join(", ")}.` : `Revalidation FAILED (${revalidation.error}).`);
  if (publicVerification) {
    log(`Public verification ${publicVerification.ok ? "passed" : "FAILED"} at ${publicVerification.url}.`);
  }
  log(`Backup: ${backupPath} (${documentCount} document(s)); audit: ${auditLogPath}; receipt: ${receiptPath}`);
  return { plan, written: true, receiptPath };
}

if (import.meta.main) {
  main().catch((error) => {
    console.error(error.message ?? error);
    process.exit(1);
  });
}
