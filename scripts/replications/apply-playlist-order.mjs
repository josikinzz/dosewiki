#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createDataClient, resolvePostgresSource } from "../lib/data-client.ts";
import { api } from "../../lib/postgres/runtime/api.ts";
import { PostgresClient } from "../../lib/postgres/runtime/client.ts";
import { PostgresDatabaseWriter, serialExecutor } from "../../lib/postgres/runtime/db.ts";
import { assertDataWritesNotFrozen } from "../../lib/runtime/dataWriteFreeze.ts";
import { getSubstanceGalleryMembers } from "../../server/lib/substanceGalleryPublicReads.ts";
import { uniqueSubstanceBySlug } from "../../server/lib/substanceGalleryCurationReads.ts";
import { withReplicationEditJournal } from "../../server/lib/replicationEditJournal.ts";
import { withPublicationOutbox } from "../../server/lib/publicationOutbox.ts";
import { normalizeGalleryCarouselOrder } from "../../src/data/substanceReplicationGallery.ts";
import {
  authorizeProductionWrite,
  createProductionWriteCommand,
  printProductionWriteCommand,
} from "../lib/production-write-command.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OPERATION = "apply-playlist-order";
const UPDATED_BY = `${OPERATION}@dosewiki.internal`;

function stableObject(value) {
  if (Array.isArray(value)) return value.map(stableObject);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [key, stableObject(entry)]),
  );
}

function sha256Digest(value) {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(stableObject(value)))
    .digest("hex");
}

function sameList(left, right) {
  return (
    Array.isArray(left) &&
    Array.isArray(right) &&
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

function writeJsonAtomic(filename, value) {
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const temp = `${filename}.tmp-${process.pid}`;
  fs.writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(temp, filename);
}

function parseFlag(argv, prefix) {
  const match = argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}

function createOperatorCtx(sqlClient) {
  const executor = serialExecutor(sqlClient, `/* ${OPERATION} */`);
  const db = new PostgresDatabaseWriter(executor, new Map());
  return {
    db,
    auth: {
      async getUserIdentity() {
        return {
          subject: OPERATION,
          tokenIdentifier: OPERATION,
          issuer: "dosewiki-operator",
          email: UPDATED_BY,
          name: OPERATION,
        };
      },
    },
    storage: {
      async getUrl() {
        return null;
      },
    },
    async runQuery() {
      throw new Error("Nested runQuery is not used in operator playlist ordering.");
    },
    async runMutation() {
      throw new Error("Nested runMutation is not used in operator playlist ordering.");
    },
  };
}

async function inspectLiveOrders(client, targetPlaylists) {
  const allEffects = targetPlaylists.some((entry) => entry.kind === "effect")
    ? await client.query(api.subjectiveEffects.getAll, {})
    : [];
  const effectBySlug = new Map(allEffects.map((effect) => [effect.slug, effect]));

  const inspected = [];
  for (const entry of targetPlaylists) {
    if (entry.kind === "effect") {
      const effect = effectBySlug.get(entry.slug);
      if (!effect) throw new Error(`Effect not found in target DB: ${entry.slug}`);
      const liveOrder = Array.isArray(effect.gallery_order) ? effect.gallery_order : [];
      inspected.push({
        ...entry,
        liveOrder,
        liveDisabled: false,
        changed: !sameList(liveOrder, entry.proposedOrder),
      });
    } else if (entry.kind === "substance") {
      const gallery = await client.query(api.substanceGalleries.getBySubstance, {
        substance_slug: entry.slug,
      });
      const liveOrder = Array.isArray(gallery?.carousel_order) ? gallery.carousel_order : [];
      inspected.push({
        ...entry,
        liveOrder,
        liveDisabled: Boolean(gallery?.disabled),
        changed: !sameList(liveOrder, entry.proposedOrder),
      });
    } else {
      throw new Error(`Unsupported playlist kind: ${entry.kind}`);
    }
  }
  return inspected;
}

async function applySinglePlaylistTx(pgClient, item, validReplicationSlugs) {
  assertDataWritesNotFrozen(OPERATION);
  const distinctProposed = new Set(item.proposedOrder);
  if (distinctProposed.size !== item.proposedOrder.length) {
    throw new Error(`${item.kind}:${item.slug} contains duplicate slugs in proposedOrder.`);
  }

  return await pgClient.sqlTransaction(async (sqlClient) => {
    const baseCtx = createOperatorCtx(sqlClient);
    const publication = withPublicationOutbox(baseCtx);
    const journal = withReplicationEditJournal(publication.ctx);
    const ctx = journal.ctx;

    if (item.kind === "effect") {
      const effect = await ctx.db
        .query("subjectiveEffects")
        .withIndex("by_slug", (q) => q.eq("slug", item.slug))
        .first();
      if (!effect) throw new Error(`Effect not found: ${item.slug}`);
      const currentOrder = Array.isArray(effect.gallery_order) ? effect.gallery_order : [];
      if (!sameList(currentOrder, item.liveOrder)) {
        throw new Error(`Effect ${item.slug} gallery_order changed concurrently; aborting.`);
      }
      for (const slug of item.proposedOrder) {
        if (!validReplicationSlugs.has(slug)) {
          throw new Error(`Effect ${item.slug} references missing replication slug "${slug}".`);
        }
      }
      await ctx.db.patch(effect._id, { gallery_order: item.proposedOrder });
    } else if (item.kind === "substance") {
      const substance = await uniqueSubstanceBySlug(ctx, item.slug);
      if (!substance) throw new Error(`Substance not found: ${item.slug}`);
      const existing = await ctx.db
        .query("substanceGalleries")
        .withIndex("by_substance", (q) => q.eq("substance_slug", item.slug))
        .first();
      if (existing?.disabled) {
        throw new Error(`Substance gallery ${item.slug} is disabled; aborting.`);
      }
      const currentOrder = Array.isArray(existing?.carousel_order) ? existing.carousel_order : [];
      if (!sameList(currentOrder, item.liveOrder)) {
        throw new Error(`Substance ${item.slug} carousel_order changed concurrently; aborting.`);
      }
      const included = await getSubstanceGalleryMembers(ctx, substance, existing);
      const normalized = normalizeGalleryCarouselOrder(
        item.proposedOrder,
        new Set(included.map((entry) => entry.row.slug)),
      );
      if (normalized.pruned.length > 0 || normalized.order.length !== item.proposedOrder.length) {
        throw new Error(
          `Substance ${item.slug} proposedOrder has ${normalized.pruned.length} non-member slug(s): ${normalized.pruned.slice(0, 5).join(", ")}`,
        );
      }
      const updated_at = new Date().toISOString();
      if (existing) {
        await ctx.db.patch(existing._id, {
          carousel_order: normalized.order,
          updated_at,
          updated_by: UPDATED_BY,
        });
      } else {
        await ctx.db.insert("substanceGalleries", {
          substance_slug: item.slug,
          curated_slugs: [],
          removed_slugs: [],
          carousel_order: normalized.order,
          updated_at,
          updated_by: UPDATED_BY,
        });
      }
    } else {
      throw new Error(`Unsupported playlist kind: ${item.kind}`);
    }

    await journal.commit({ actorEmail: UPDATED_BY });
    await publication.commit();
    return { kind: item.kind, slug: item.slug, count: item.proposedOrder.length };
  });
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(`
Apply reviewed replication playlist orders to Postgres (Guarded Writer).

Usage (Dry-Run):
  DATA_BACKEND=postgres bun run replications:order:apply -- \\
    --plan=runs/replication-ordering/<run>/plan.json --dry-run --allow-remote

Usage (Approved Write):
  DATA_BACKEND=postgres bun run replications:order:apply -- \\
    --plan=runs/replication-ordering/<run>/plan.json \\
    --write --allow-remote \\
    --confirm-write=${OPERATION} \\
    --expected-deployment=<host/db> \\
    --confirm-playlist-order \\
    --digest=<plan-payload-digest> \\
    [--canary=<n>]
`);
    process.exit(0);
  }

  const planArg = parseFlag(argv, "--plan=");
  if (!planArg) {
    throw new Error("--plan=<path-to-plan.json> is required.");
  }
  const planPath = path.resolve(ROOT, planArg);
  if (!fs.existsSync(planPath)) {
    throw new Error(`Plan file not found: ${planPath}`);
  }

  const plan = JSON.parse(fs.readFileSync(planPath, "utf8"));
  if (!Array.isArray(plan?.playlists) || plan.playlists.length === 0) {
    throw new Error(`Plan file contains no playlists: ${planPath}`);
  }

  const recomputedDigest = sha256Digest(
    plan.playlists.map((p) => ({
      kind: p.kind,
      slug: p.slug,
      proposedOrder: p.proposedOrder,
    })),
  );
  if (plan.payloadDigest && plan.payloadDigest !== recomputedDigest) {
    throw new Error(
      `Plan digest mismatch: stored ${plan.payloadDigest} vs computed ${recomputedDigest}`,
    );
  }

  const command = createProductionWriteCommand({
    operation: OPERATION,
    argv,
    startDir: ROOT,
  });
  printProductionWriteCommand(command);
  if (command.writeRequested) authorizeProductionWrite(command);

  const readUrl = command.writeRequested
    ? command.targetUrl
    : command.targetUrl || resolvePostgresSource({ argv }).url;
  if (!readUrl) {
    throw new Error("Set TARGET_POSTGRES_URL (or --target) to inspect or apply playlist orders.");
  }

  const canaryRaw = parseFlag(argv, "--canary=");
  const canaryLimit = canaryRaw ? Number.parseInt(canaryRaw, 10) : null;
  if (canaryRaw !== null && (!Number.isFinite(canaryLimit) || canaryLimit <= 0)) {
    throw new Error(`Invalid --canary value: ${canaryRaw}`);
  }

  const targetPlaylists = canaryLimit
    ? plan.playlists.slice(0, canaryLimit)
    : plan.playlists;

  const client = createDataClient({ argv, target: readUrl }).client;
  const inspected = await inspectLiveOrders(client, targetPlaylists);
  const toApply = inspected.filter((item) => item.changed && !item.liveDisabled);

  const summary = {
    plan: path.relative(ROOT, planPath),
    payloadDigest: recomputedDigest,
    playlistsInspected: inspected.length,
    playlistsChanging: toApply.length,
    playlistsUnchanged: inspected.filter((item) => !item.changed).length,
    playlistsDisabled: inspected.filter((item) => item.liveDisabled).length,
    effectsChanging: toApply.filter((item) => item.kind === "effect").length,
    substancesChanging: toApply.filter((item) => item.kind === "substance").length,
  };
  console.log(JSON.stringify(summary, null, 2));

  if (command.dryRun) {
    console.log("\n[DRY RUN] No mutations executed.");
    console.log(
      `To apply after explicit approval, pass:\n  --write --allow-remote --confirm-write=${OPERATION} --expected-deployment=${command.deploymentFingerprint || "<host/db>"} --confirm-playlist-order --digest=${recomputedDigest}`,
    );
    return;
  }

  const requestedDigest = parseFlag(argv, "--digest=");
  if (!argv.includes("--confirm-playlist-order") || requestedDigest !== recomputedDigest) {
    throw new Error(
      `Write requires --confirm-playlist-order --digest=${recomputedDigest}`,
    );
  }

  if (toApply.length === 0) {
    console.log("\nAll target playlists already match the reviewed plan. Nothing to write.");
    return;
  }

  const rollbackPath = path.join(
    path.dirname(planPath),
    `rollback-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
  );
  writeJsonAtomic(rollbackPath, {
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    targetDeployment: command.deploymentFingerprint,
    payloadDigest: recomputedDigest,
    playlists: toApply.map((item) => ({
      kind: item.kind,
      slug: item.slug,
      previousOrder: item.liveOrder,
    })),
  });
  console.log(`Rollback ledger written: ${path.relative(ROOT, rollbackPath)}`);

  const allReplications = await client.query(api.replications.getAll, {});
  const validReplicationSlugs = new Set(allReplications.map((row) => row.slug));

  const pgClient = PostgresClient.fromUrl(command.targetUrl);
  const results = [];
  try {
    for (const [index, item] of toApply.entries()) {
      process.stderr.write(
        `\rApplying ${index + 1}/${toApply.length}: [${item.kind}] ${item.slug}          `,
      );
      const result = await applySinglePlaylistTx(pgClient, item, validReplicationSlugs);
      results.push(result);
    }
    process.stderr.write("\n");
  } finally {
    await pgClient.end();
  }

  // Read-back verification
  const verified = await inspectLiveOrders(client, toApply);
  const mismatches = verified.filter((item) => item.changed);
  if (mismatches.length > 0) {
    throw new Error(
      `Post-write verification failed for: ${mismatches.map((m) => `${m.kind}:${m.slug}`).join(", ")}`,
    );
  }

  console.log(
    JSON.stringify(
      {
        applied: results.length,
        verified: results.length,
        effectsApplied: results.filter((r) => r.kind === "effect").length,
        substancesApplied: results.filter((r) => r.kind === "substance").length,
        rollbackLedger: path.relative(ROOT, rollbackPath),
        publicationOutbox: "enqueued automatically per playlist transaction",
      },
      null,
      2,
    ),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error("Fatal error:", error);
    process.exit(1);
  });
}
