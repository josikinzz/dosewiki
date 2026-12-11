#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { createDataClient } from "../lib/data-client.ts";
import { api } from "../../lib/postgres/runtime/api.ts";
import { getFlagValue } from "../lib/data-ops-run-context.mjs";
import {
  authorizeProductionWrite,
  createProductionWriteCommand,
  printProductionWriteCommand,
  requireProductionWriteCredential,
} from "../lib/production-write-command.mjs";

const OPERATION = "delete-audited-replications";
const DEFAULT_BACKUP_DIR = "outputs/replication-deletions";

export function planAuditedDeletions(planRows, replications) {
  const liveBySlug = new Map();
  for (const row of replications) {
    const held = liveBySlug.get(row.slug);
    if (held) held.push(row);
    else liveBySlug.set(row.slug, [row]);
  }

  const deletions = [];
  const blocked = [];
  const settled = [];
  const seen = new Set();

  for (const entry of planRows) {
    const slug = typeof entry?.slug === "string" ? entry.slug : "";
    if (!slug || typeof entry.title !== "string" || typeof entry.artist !== "string") {
      blocked.push({ slug: slug || "(missing slug)", reason: "plan row needs slug, title and artist" });
      continue;
    }
    if (seen.has(slug)) {
      blocked.push({ slug, reason: "slug is listed more than once in the plan" });
      continue;
    }
    seen.add(slug);

    const live = liveBySlug.get(slug) ?? [];
    if (live.length === 0) {
      settled.push(slug);
      continue;
    }
    if (live.length > 1) {
      blocked.push({ slug, reason: `slug is held by ${live.length} rows` });
      continue;
    }

    const row = live[0];
    if (row.title !== entry.title || row.artist !== entry.artist) {
      blocked.push({
        slug,
        reason: `stored title or artist differs from the reviewed plan (stored: ${JSON.stringify(row.title)} by ${JSON.stringify(row.artist)})`,
      });
      continue;
    }
    if (!row.storage_id && !row.r2_key) {
      blocked.push({ slug, reason: "row has neither a storage id nor an R2 key to audit against" });
      continue;
    }

    deletions.push({
      id: row._id,
      slug: row.slug,
      title: row.title,
      artist: row.artist,
      storageId: row.storage_id || null,
      r2Key: row.r2_key || null,
    });
  }

  return { deletions, blocked, settled };
}

export function digestDeletionPlan(deletions) {
  const canonical = [...deletions]
    .sort((left, right) => left.slug.localeCompare(right.slug))
    .map((row) => [row.id, row.slug, row.title, row.artist, row.storageId, row.r2Key]);
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

function readPlanRows(planPath) {
  const parsed = JSON.parse(fs.readFileSync(planPath, "utf8"));
  const rows = Array.isArray(parsed) ? parsed : parsed?.rows;
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("The plan file must hold a non-empty rows list of { slug, title, artist }.");
  }
  return rows;
}

function writeBackup({ repoRoot, backupDir, deletions, replications, digest, fingerprint }) {
  const ids = new Set(deletions.map((row) => row.id));
  const directory = path.resolve(repoRoot, backupDir);
  fs.mkdirSync(directory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = path.join(directory, `${stamp}-${OPERATION}.json`);
  fs.writeFileSync(
    file,
    `${JSON.stringify(
      {
        operation: OPERATION,
        deployment: fingerprint,
        planDigest: digest,
        rows: replications.filter((row) => ids.has(row._id)),
      },
      null,
      2,
    )}\n`,
    { flag: "wx" },
  );
  return file;
}

async function main() {
  const argv = process.argv.slice(2);
  const command = createProductionWriteCommand({ operation: OPERATION, argv });
  printProductionWriteCommand(command);
  if (!command.targetUrl) {
    throw new Error("Pass an explicit --target or TARGET_POSTGRES_URL for dry runs and writes.");
  }

  const planPath = getFlagValue(argv, "--plan");
  if (!planPath) {
    throw new Error("Pass --plan=<path> to the reviewed JSON list of { slug, title, artist } rows.");
  }
  const planRows = readPlanRows(planPath);

  const client = createDataClient({ target: command.targetUrl, argv }).client;
  const before = await client.query(api.replications.getAll, {});
  const { deletions, blocked, settled } = planAuditedDeletions(planRows, before);
  const digest = digestDeletionPlan(deletions);

  console.log(`\nScanned ${before.length} replications against ${planRows.length} plan rows.`);
  console.log(`Deletions: ${deletions.length}; blocked: ${blocked.length}; already absent: ${settled.length}\n`);
  for (const row of deletions) {
    console.log(`  DELETE ${row.slug}\n    ${JSON.stringify(row.title)} by ${JSON.stringify(row.artist)} (${row.storageId ? "storage id" : "R2 key"} audited)`);
  }
  for (const slug of settled) console.log(`  ABSENT ${slug}`);
  for (const item of blocked) console.warn(`  BLOCKED ${item.slug}: ${item.reason}`);
  console.log(`\nPlan digest: ${digest}`);

  if (command.dryRun) {
    console.log("Dry run: no writes performed.");
    if (deletions.length > 0 && blocked.length === 0) {
      console.log(
        `Reviewed write adds: --write --confirm-write=${OPERATION} --expected-deployment=${command.deploymentFingerprint} --plan-sha256=${digest}`,
      );
    }
    await client.end?.();
    return;
  }

  authorizeProductionWrite(command);
  if (blocked.length > 0) {
    throw new Error(`Refusing to write: ${blocked.length} plan rows are blocked.`);
  }
  if (deletions.length === 0) {
    throw new Error("Refusing to write: the plan matches no live replication.");
  }
  if (getFlagValue(argv, "--plan-sha256") !== digest) {
    throw new Error(`${OPERATION} requires --plan-sha256=${digest} from the reviewed dry run.`);
  }
  const { token: apiKey } = requireProductionWriteCredential("replicationMaintenance");

  const backupFile = writeBackup({
    repoRoot: command.repoRoot,
    backupDir: getFlagValue(argv, "--backup-dir") ?? DEFAULT_BACKUP_DIR,
    deletions,
    replications: before,
    digest,
    fingerprint: command.deploymentFingerprint,
  });
  console.log(`Backup of the rows to delete: ${backupFile}`);

  let deleted = 0;
  for (const row of deletions) {
    const result = await client.mutation(api.replications.deleteAuditedRow, {
      apiKey,
      id: row.id,
      expectedSlug: row.slug,
      expectedTitle: row.title,
      expectedArtist: row.artist,
      ...(row.storageId ? { expectedStorageId: row.storageId } : {}),
      ...(row.r2Key ? { expectedR2Key: row.r2Key } : {}),
      requireDuplicate: false,
    });
    deleted += 1;
    console.log(`  DELETED ${row.slug} ${JSON.stringify(result.referencesRemoved)}`);
  }

  const after = await client.query(api.replications.getAll, {});
  const removed = new Set(deletions.map((row) => row.id));
  const survivors = after.filter((row) => removed.has(row._id));
  console.log(`\nDeleted: ${deleted}. Replications before: ${before.length}; after: ${after.length}.`);
  await client.end?.();
  if (survivors.length !== 0 || after.length !== before.length - deleted) {
    throw new Error("Post-write verification failed: the stored rows do not match the reviewed plan.");
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
