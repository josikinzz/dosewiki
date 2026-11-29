import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";

import { getPublicDataReadAdapter } from "../../lib/data/publicData.reads";
import { getPostgresClient } from "../../lib/postgres/runtime/backend";
import { GLOSS_MAX_LENGTH, GlossaryGlossError, knownGlossaryTerms, loadGlosses, upsertGlosses } from "../../lib/translation/glossaryGloss";
import { glossaryChangeImpact, glossChangesByLocale, queueGlossChanges, type GlossEdit } from "../../lib/translation/glossaryImpact";
import { SEGMENT_STAMP_UPGRADE_MESSAGE } from "../../lib/translation/reviewStore";
import { unsettledStampLocales } from "../../lib/translation/segmentStampGuard";
import { authorizeProductionWrite, createProductionWriteCommand } from "../lib/production-write-command.mjs";
import { guardTarget } from "../postgres/targetGuard";

const GLOSSES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../data/i18n/glossary/glosses");
const SEEDED_BY = "seed:load-glosses";
const OPERATION = "load-glosses";

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    target: { type: "string" },
    force: { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    write: { type: "boolean", default: false },
    "confirm-write": { type: "string" },
    "expected-deployment": { type: "string" },
    "allow-remote": { type: "boolean", default: false },
  },
});

const command = createProductionWriteCommand({
  operation: OPERATION,
  env: values.write ? process.env : { ...process.env, DATA_BACKEND: "postgres" },
  loadsEnvLocal: false,
});
const dryRun = !values.write;
const target = command.targetUrl;
if (!target) throw new Error("Pass --target <url> or set TARGET_POSTGRES_URL");
if (values.write) authorizeProductionWrite(command);
else guardTarget(target, values["allow-remote"]);

process.env.DATA_BACKEND = "postgres";
process.env.POSTGRES_POOLED_URL = target;
delete process.env.POSTGRES_DIRECT_URL;

async function readSeeds(): Promise<Map<string, { gloss: string; file: string }>> {
  const files = (await readdir(GLOSSES_DIR)).filter((name) => name.endsWith(".json")).sort();
  if (files.length === 0) throw new Error(`No seed files under ${GLOSSES_DIR}`);
  const seeds = new Map<string, { gloss: string; file: string }>();
  const duplicates: string[] = [];
  for (const file of files) {
    const parsed: unknown = JSON.parse(await readFile(path.join(GLOSSES_DIR, file), "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(`${file} is not a flat { term: gloss } object`);
    for (const [term, gloss] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof gloss !== "string") throw new Error(`${file}: the gloss for "${term}" is not a string`);
      const key = term.trim().toLowerCase();
      const prior = seeds.get(key);
      if (prior) duplicates.push(`"${term}" in ${file} and ${prior.file}`);
      seeds.set(key, { gloss, file });
    }
  }
  if (duplicates.length > 0) throw new Error(`Terms seeded twice:\n  ${duplicates.join("\n  ")}`);
  return seeds;
}

async function main() {
  const seeds = await readSeeds();
  const universe = await knownGlossaryTerms(getPublicDataReadAdapter());
  const byKey = new Map(universe.map((entry) => [entry.term.toLowerCase(), entry]));

  const unknown: string[] = [];
  const invalid: string[] = [];
  const rows: { term: string; kind: string; gloss: string }[] = [];
  for (const [key, { gloss, file }] of seeds) {
    const known = byKey.get(key);
    if (!known) {
      unknown.push(`${key} (${file})`);
      continue;
    }
    const trimmed = gloss.trim();
    if (trimmed.length === 0 || trimmed.length > GLOSS_MAX_LENGTH) {
      invalid.push(`${known.term} (${file}): ${trimmed.length} characters, limit ${GLOSS_MAX_LENGTH}`);
      continue;
    }
    rows.push({ term: known.term, kind: known.kind, gloss: trimmed });
  }
  if (unknown.length > 0) {
    console.error(`Refusing ${unknown.length} term(s) neither the site publishes nor any locale's glossary holds:\n  ${unknown.join("\n  ")}`);
    process.exitCode = 1;
  }
  if (invalid.length > 0) {
    console.error(`Refusing ${invalid.length} gloss(es) that are empty or over the limit:\n  ${invalid.join("\n  ")}`);
    process.exitCode = 1;
  }
  if (process.exitCode) return;

  const existing = await loadGlosses();
  const existingKeys = new Set(Object.keys(existing).map((term) => term.toLowerCase()));
  const pending = values.force ? rows : rows.filter((row) => !existingKeys.has(row.term.toLowerCase()));
  const skipped = rows.length - pending.length;

  console.log(`Seed files    ${seeds.size} term(s) across ${GLOSSES_DIR}`);
  console.log(`Known terms   ${universe.length}, ${Object.keys(existing).length} already glossed`);
  console.log(`To write      ${pending.length}${skipped > 0 ? ` (${skipped} already glossed, kept; pass --force to overwrite)` : ""}`);

  const previous = new Map(Object.entries(existing).map(([term, gloss]) => [term.toLowerCase(), gloss]));
  const edits: GlossEdit[] = pending.map((row) => ({ term: row.term, previousGloss: previous.get(row.term.toLowerCase()) ?? "", nextGloss: row.gloss }));
  const byLocale = await glossChangesByLocale(edits);
  const preview = new Map<string, { segments: number; pages: number; terms: string[] }>();
  for (const [locale, changes] of byLocale) {
    const impact = await glossaryChangeImpact(locale, changes);
    preview.set(locale, { ...impact.total, terms: changes.map((change) => change.term) });
    console.log(`Retranslate   ${locale}: ${impact.total.segments} stored paragraph(s) on ${impact.total.pages} page(s) use a changed gloss${dryRun ? " and would be queued after the write" : ""}`);
  }
  const unsettled = await unsettledStampLocales(null);
  if (unsettled.length > 0) console.log(`Refused       ${SEGMENT_STAMP_UPGRADE_MESSAGE} Run translate:segment-stamps for ${unsettled.join(", ")} first.`);

  let written = 0;
  if (dryRun) {
    console.log(`Dry run: write with DATA_BACKEND=postgres --write --confirm-write=${OPERATION} --expected-deployment=${command.deploymentFingerprint}.`);
  } else if (pending.length > 0) {
    try {
      written = await upsertGlosses(pending, SEEDED_BY);
    } catch (error) {
      if (error instanceof GlossaryGlossError) {
        console.error(error.message);
        process.exitCode = 1;
        return;
      }
      throw error;
    }
    console.log(`Written       ${written}`);
    for (const outcome of await queueGlossChanges(edits)) {
      if (outcome.status === "queued") {
        console.log(`Queued        ${outcome.locale}: ${outcome.segments} paragraph(s) on ${outcome.pages} page(s), run ${outcome.runId ?? "none"}`);
        continue;
      }
      console.log(`Not queued    ${outcome.reason}`);
      for (const [locale, { segments, pages, terms }] of preview) {
        console.log(`  ${locale}: ${segments} paragraph(s) on ${pages} page(s). Queue with:\n    DATA_BACKEND=postgres bun --preload ./scripts/postgres/preload-server-only.ts scripts/translation/live-mirror.ts enqueue --locale=${locale} ${terms.map((term) => `--term=${JSON.stringify(term)}`).join(" ")} --target "$TARGET_POSTGRES_URL" --allow-remote --write --confirm-write=live-mirror-enqueue --expected-deployment=${command.deploymentFingerprint}`);
      }
      process.exitCode = 2;
    }
  }

  const glossed = new Set([...existingKeys, ...(dryRun ? [] : pending.map((row) => row.term.toLowerCase()))]);
  const missing = universe.filter((entry) => !glossed.has(entry.term.toLowerCase()));
  console.log(`Still without a gloss: ${missing.length}`);
  for (const entry of missing) console.log(`  ${entry.term}  [${entry.kind}]`);
}

try {
  await main();
} finally {
  await getPostgresClient().end();
}
