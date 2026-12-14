import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";

import { splitAboutMarkdown } from "../../src/data/content/aboutSections";
import { readGlossaryRows } from "../../lib/translation/glossary";
import * as live from "../../lib/translation/liveTranslation";
import { planBatches, translateBatchWithRetries, type WorkUnit } from "./engine.mjs";
import { acceptedCheckpointTarget, catalogCheckpointKey, catalogUsesVCode, readCatalogCheckpoint, writeCatalogCheckpoint } from "./ui-catalog-checkpoint.mjs";
import { segmentHash } from "./segment-manifest.mjs";
import {
  collectKeys,
  loadChemicalClassKeys,
  loadDrugClassContentKeys,
  loadFieldLabelKeys,
  loadIndexLabelKeys,
  loadPsychoactiveSummaryKeys,
  loadSubstanceClassificationKeys,
} from "./ui-catalog-sources";
import { isBlocking, validateSegment } from "./validate.mjs";
import { buildUiCatalogProvenance, compileUiCatalog, expandUiGlossaryAliases, expandUiGlossaryUses, getUiCatalogGlossaryMisses, parseUiCatalogProvenance, type UiCatalogPendingRefresh } from "../../lib/translation/uiCatalogCompiler";
import { catalogOutputDamage, describeDamage } from "./ui-catalog-guard.mjs";
import { writeUiCatalogCoverage } from "./ui-catalog-coverage";
import { writeUiClientPacks } from "./ui-client-packs";
import { glossaryUsesDigestInput } from "./glossary-use.mjs";
import { getApprovedUiTranslationsDigest, nextPendingRefresh, type UiCatalogPublication } from "../../lib/translation/uiCatalogPublication";
import { getUiMessageDefinition, UI_MESSAGE_ALIASES, UI_MESSAGE_DEFINITIONS } from "../../src/i18n/uiMessageDefinitions";
import { UI_MESSAGE_SEEDS } from "../../src/i18n/uiMessageSeeds";
import { guardTarget } from "../postgres/targetGuard";

const USAGE = `Usage: bun --preload ./scripts/postgres/preload-server-only.ts scripts/translation/ui-catalog.ts [options]
  --locale=<code>          Target locale (default: zh-Hans)
  --seed=<layout run>      Seed from a layout run's source export and translations
  --checkpoint=<tmp/path> Reuse translations under this checkout's ignored tmp/
  --offline               Compile local seeds without reading Postgres or calling a model
  --write                 Write local catalog artifacts; omit to preview
  --report                Preview only: list every string that would be re-queued and why, plus advisory glossary mentions
  --live-copy             Include current copy from the selected Postgres read target
  --max-units=<n>         Limit model translation units
  --target=<postgres-url> Online read target (or TARGET_POSTGRES_URL)
  --allow-remote          Allow a remote read target with the required target guards`;

const GLOSSARY_KINDS = new Set([
  "effect-name",
  "effect-category",
  "chemical-class",
  "chemical-class-alias",
  "psychoactive-class",
  "register",
  "replication",
  "site-name",
  "index-name",
  "effect-subcategory",
  "section-heading",
  "route",
  "enum:interaction-tier",
  "reagent-name",
]);

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    locale: { type: "string", default: "zh-Hans" },
    seed: { type: "string" },
    checkpoint: { type: "string" },
    "live-copy": { type: "boolean", default: false },
    write: { type: "boolean", default: false },
    report: { type: "boolean", default: false },
    "max-units": { type: "string" },
    offline: { type: "boolean", default: false },
    target: { type: "string" },
    "allow-remote": { type: "boolean", default: false },
  },
});

const localeCode = values.locale as string;
const checkpointPath = values.checkpoint ? path.resolve(repoRoot, values.checkpoint) : undefined;
if (checkpointPath && !checkpointPath.startsWith(path.join(repoRoot, "tmp") + path.sep))
  throw new Error("--checkpoint must be a path under this checkout's ignored tmp/ directory");
const catalogPath = path.join(repoRoot, "content/i18n/messages", `${localeCode}.json`);
const publicationPath = path.join(repoRoot, "src/i18n/catalogPublication.json");
const digestPath = path.join(repoRoot, "src/i18n/catalogDigests.generated.json");
const inventoryPath = path.join(repoRoot, "src/i18n/uiWorkbenchInventory.generated.json");
const provenancePath = path.join(repoRoot, "src/i18n/catalogProvenance", `${localeCode}.json`);
if (!/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(localeCode)) throw new Error("Invalid locale code");
if (values.offline && values["live-copy"]) throw new Error("--offline cannot read --live-copy");
if (values.report && values.write) throw new Error("--report is a preview; it cannot be combined with --write");
if (!values.offline) {
  const target = values.target ?? process.env.TARGET_POSTGRES_URL;
  if (!target) throw new Error("Online catalog builds require --target <postgres-url> or TARGET_POSTGRES_URL; use --offline for local seeds only\n" + USAGE);
  guardTarget(target, values["allow-remote"]);
  process.env.DATA_BACKEND = "postgres";
  process.env.POSTGRES_POOLED_URL = target;
  delete process.env.POSTGRES_DIRECT_URL;
}

type WarningBannerTextProjection = {
  severityLabel?: string;
  headline?: string;
  points: string[];
};

function projectWarningBannerText(row: unknown): WarningBannerTextProjection | null {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const severityLabel = "severityLabel" in row && typeof row.severityLabel === "string"
    ? row.severityLabel
    : undefined;
  const headline = "headline" in row && typeof row.headline === "string"
    ? row.headline
    : undefined;
  const rawPoints = "points" in row ? row.points : undefined;
  const points: string[] = Array.isArray(rawPoints)
    ? rawPoints.filter((point: unknown): point is string => typeof point === "string")
    : [];
  return { severityLabel, headline, points };
}

async function loadWarningBannerKeys(): Promise<Set<string>> {
  const out = new Set<string>();
  if (!values["live-copy"]) return out;
  const { getPublicDataReadAdapter } = await import("../../lib/data/publicData.reads");
  const rawRows = await getPublicDataReadAdapter().getPublicWarningBannerPresets();
  if (!Array.isArray(rawRows)) {
    throw new Error("Public warning-banner corpus is not an array");
  }
  const rows: unknown[] = rawRows;
  for (const row of rows) {
    const preset = projectWarningBannerText(row);
    if (!preset) continue;
    for (const text of [preset.severityLabel, preset.headline]) {
      if (text?.trim()) out.add(text);
    }
    for (const point of preset.points) {
      if (point.trim()) out.add(point);
    }
  }
  return out;
}

async function loadAboutSectionKeys(): Promise<Set<string>> {
  const out = new Set<string>();
  const addDocument = (markdown: string, subtitle: string) => {
    const sections = splitAboutMarkdown(markdown.trim());
    for (const body of [sections.introduction, sections.sources, sections.history]) {
      if (body.trim()) out.add(body);
    }
    if (subtitle.trim()) out.add(subtitle.trim());
  };
  const readSeed = async (file: string) => {
    const full = path.join(repoRoot, file);
    return existsSync(full) ? readFile(full, "utf8") : "";
  };
  addDocument(
    await readSeed("content/about/about.md"),
    await readSeed("content/about/subtitle.md"),
  );
  if (values["live-copy"]) {
    const { getPublicDataReadAdapter } = await import("../../lib/data/publicData.reads");
    const about = await getPublicDataReadAdapter().getPublicAboutConfig();
    addDocument(about?.aboutMarkdown ?? "", about?.aboutSubtitle ?? "");
  }
  return out;
}

async function loadSeed(): Promise<Map<string, string>> {
  const seed = new Map<string, string>();
  if (!values.seed) return seed;
  const runDir = path.resolve(repoRoot, values.seed);
  const exportPath = path.join(runDir, "source-export.json");
  const checkpointPath = path.join(runDir, "translations.jsonl");
  if (!existsSync(exportPath) || !existsSync(checkpointPath)) {
    throw new Error(`${values.seed} lacks source-export.json or translations.jsonl`);
  }
  const sources = new Map<string, string>();
  const visit = (node: unknown): void => {
    if (typeof node === "string") sources.set(segmentHash(node), node);
    else if (Array.isArray(node)) node.forEach(visit);
    else if (node && typeof node === "object") Object.values(node).forEach(visit);
  };
  visit(JSON.parse(await readFile(exportPath, "utf8")));
  for (const line of (await readFile(checkpointPath, "utf8")).split("\n")) {
    if (!line.trim()) continue;
    const entry = JSON.parse(line) as { hash: string; target: string; defects?: string[] };
    const source = sources.get(entry.hash);
    if (!source || !entry.target || isBlocking(entry.defects ?? [])) continue;
    seed.set(source, entry.target);
  }
  return seed;
}

async function loadGlossaryKeys(lastCompiledAt: number | null): Promise<{ glossary: Map<string, string>; changedSinceLastCompile: Set<string> | null }> {
  const out = new Map<string, string>();
  const changedSinceLastCompile = new Set<string>();
  for (const row of await readGlossaryRows(localeCode, { status: "approved" })) {
    if (GLOSSARY_KINDS.has(row.kind) || row.label_only) out.set(row.term, row.target);
    if (lastCompiledAt !== null && (row.reviewed_at ?? row.updated_at) > lastCompiledAt) changedSinceLastCompile.add(row.term);
  }
  return { glossary: expandUiGlossaryAliases(out), changedSinceLastCompile: lastCompiledAt === null ? null : changedSinceLastCompile };
}

async function readProvenance() {
  if (!existsSync(provenancePath)) return null;
  return parseUiCatalogProvenance(JSON.parse(await readFile(provenancePath, "utf8")), localeCode);
}

function describeRefresh(entry: UiCatalogPendingRefresh): string {
  if (entry.reason === "source-changed") return "source text changed since it was translated";
  return `${entry.term} renamed ${entry.previousTarget ? `${entry.previousTarget} -> ` : "after the last compile (earlier rendering not recorded) -> "}${entry.expectedTarget}`;
}

async function loadCopyKeys(): Promise<Set<string>> {
  const out = new Set<string>();
  const add = (rows: unknown) => {
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      const body = (row as { body?: unknown }).body;
      if (typeof body === "string" && body.trim()) out.add(body);
      const items = (row as { items?: unknown }).items;
      if (Array.isArray(items)) for (const item of items) if (typeof item === "string" && item.trim()) out.add(item);
    }
  };
  add(JSON.parse(await readFile(path.join(repoRoot, "content/copy-blocks/copyBlocks.json"), "utf8")));
  if (values["live-copy"]) {
    const { getPublicDataReadAdapter } = await import("../../lib/data/publicData.reads");
    add(await getPublicDataReadAdapter().getPublicCopyBlocks());
  }
  return out;
}

async function main() {
  const keys = await collectKeys();
  for (const [id, definition] of Object.entries(UI_MESSAGE_DEFINITIONS)) {
    keys.set(id, new Set(definition.locations));
  }
  for (const body of await loadCopyKeys()) {
    if (!keys.has(body)) keys.set(body, new Set(["copyBlocks"]));
  }
  for (const label of await loadIndexLabelKeys()) {
    if (!keys.has(label)) keys.set(label, new Set(["psychoactiveIndexManual"]));
  }
  for (const text of await loadChemicalClassKeys()) {
    if (!keys.has(text)) keys.set(text, new Set(["chemicalIndexManual"]));
  }
  for (const text of loadDrugClassContentKeys()) {
    if (!keys.has(text)) keys.set(text, new Set(["drugClassContent"]));
  }
  for (const text of loadPsychoactiveSummaryKeys()) {
    if (!keys.has(text)) keys.set(text, new Set(["psychoactiveSummaries"]));
  }
  for (const text of await loadWarningBannerKeys()) {
    if (!keys.has(text)) keys.set(text, new Set(["warningBanners"]));
  }
  const classificationKeys = await loadSubstanceClassificationKeys();
  for (const label of classificationKeys) {
    if (!keys.has(label)) keys.set(label, new Set(["SubstanceIndex.classification"]));
  }
  for (const section of await loadAboutSectionKeys()) {
    if (!keys.has(section)) keys.set(section, new Set(["aboutContent"]));
  }
  for (const label of await loadFieldLabelKeys()) {
    if (!keys.has(label)) keys.set(label, new Set(["fieldRegistry"]));
  }
  const baselineGlossary = new Map(Object.entries(UI_MESSAGE_DEFINITIONS).flatMap(([id, definition]) => {
    const target = UI_MESSAGE_SEEDS[localeCode]?.[id];
    return target ? definition.glossaryTerms.map((term) => [term, target] as const) : [];
  }));
  const publications: Record<string, UiCatalogPublication> = existsSync(publicationPath)
    ? JSON.parse(await readFile(publicationPath, "utf8")) : {};
  const recordedProvenance = await readProvenance();
  const previousCompiledAt = !recordedProvenance && publications[localeCode]?.approvedUiSource === "store" ? Date.parse(publications[localeCode].compiledAt) : NaN;
  const onlineBaseline = Number.isFinite(previousCompiledAt) ? previousCompiledAt : null;
  const loaded = values.offline ? null : await loadGlossaryKeys(onlineBaseline);
  const glossary = loaded?.glossary ?? new Map<string, string>();
  const translationContext = values.offline ? undefined : await live.loadTranslationContext(localeCode);
  const auditGlossary = values.offline ? baselineGlossary : new Map([
    ...Object.entries(translationContext!.glossary), ...glossary,
  ]);
  const uses = translationContext?.uses ?? {};
  for (const term of glossary.keys()) {
    if (!keys.has(term)) keys.set(term, new Set(["glossary"]));
  }
  const glossaryByFoldedTerm = new Map(
    [...glossary].map(([term, target]) => [term.toLocaleLowerCase("en-US"), target]),
  );
  for (const label of classificationKeys) {
    const target = glossaryByFoldedTerm.get(label.toLocaleLowerCase("en-US"));
    if (target && !glossary.has(label)) glossary.set(label, target);
  }
  const existing: Record<string, string> = existsSync(catalogPath)
    ? JSON.parse(await readFile(catalogPath, "utf8"))
    : {};
  const inventory = Object.fromEntries([...keys].filter(([key]) => !UI_MESSAGE_ALIASES[key]).map(([key, locations]) => {
    const definition = getUiMessageDefinition(key);
    const id = definition ? key : `legacy.${createHash("sha256").update(key).digest("hex")}`;
    return [id, {
      catalogKey: key,
      source: definition?.source ?? key,
      context: definition?.context ?? (key === "Light"
        ? "Dose intensity label: light. Appearance controls have a separate appearance.light message."
        : key === "Alcohol"
        ? "Chemical class: the alcohols, compounds with a hydroxyl group on a saturated carbon. Follows the approved glossary. The drink has a separate substance.alcohol message."
        : "UI label or copy rendered through the translation catalog. Inspect source locations for its usage."),
      locations: [...locations].sort(),
      glossaryTerms: definition?.glossaryTerms ?? [key],
    }];
  }).sort(([a], [b]) => String(a).localeCompare(String(b))));
  if (values.offline) for (const key of Object.keys(existing)) {
    if (!keys.has(key)) keys.set(key, new Set(["existing catalog (offline)"]));
  }
  const approvedOverrides = values.offline ? {} : await (
    await import("../../lib/translation/uiTranslationStore")
  ).readApprovedUiTranslations(localeCode);
  const { catalog: next, pending: pendingKeys, pendingRefresh, glossaryMisses } = compileUiCatalog({
    locale: localeCode, keys: keys.keys(), existing, glossary,
    approvedOverrides, auditGlossary, uses, seed: await loadSeed(),
    provenance: values.offline ? null : recordedProvenance, changedSinceLastCompile: loaded?.changedSinceLastCompile ?? null,
  });
  const refreshByKey = new Map(pendingRefresh.map((entry) => [entry.catalogKey, entry]));
  const kept = new Map<string, UiCatalogPendingRefresh>();
  const keyByHash = new Map<string, string>();
  const pending: WorkUnit[] = pendingKeys.map((key) => {
    const definition = getUiMessageDefinition(key);
    const source = definition?.source ?? key;
    const hash = segmentHash(key);
    keyByHash.set(hash, key);
    return {
      hash, source, context: [definition?.context,
        /\[[^\]]+\]\(/.test(source) ? "Markdown copy: preserve each link destination and every {{placeholder}} exactly; translate only the link label and prose." : undefined,
      ].filter(Boolean).join("\n") || undefined, contextClass: "prose", group: "ui",
      markup: catalogUsesVCode(source), words: source.split(/\s+/).length, occurrences: keys.get(key)?.size ?? 1,
    };
  });
  const dropped = Object.keys(existing).filter((key) => !keys.has(key)).length;

  console.log(`Locale   ${localeCode}`);
  console.log(`Keys     ${keys.size} in source, ${Object.keys(existing).length} in catalog`);
  console.log(`Plan     ${Object.keys(next).length} resolved, ${pending.length} to translate, ${dropped} dropped`);
  const advisory = glossaryMisses.filter((miss) => !refreshByKey.has(miss.catalogKey));
  console.log(`Refresh  ${pendingRefresh.length} existing entries re-queued (${values.offline ? "offline: no glossary read, text preserved" : recordedProvenance ? "renamed glossary rows or changed source since each entry was translated; entries without provenance are recorded, not re-queued" : onlineBaseline !== null ? "no provenance recorded yet; rows approved after the last online compile count as renamed" : "no provenance and no earlier online compile; existing entries are recorded, not re-queued"}; human overrides excluded)`);
  console.log(`Advisory ${advisory.length} glossary mentions not carried in ${new Set(advisory.map((miss) => miss.catalogKey)).size} entries (reported, not re-queued)`);

  if (!values.write) {
    const limit = values.report ? Infinity : 40;
    for (const unit of pending.slice(0, limit)) {
      const refresh = refreshByKey.get(keyByHash.get(unit.hash)!);
      console.log(`  - ${JSON.stringify(unit.source.length > 160 ? `${unit.source.slice(0, 160)}...` : unit.source)}: ${refresh ? describeRefresh(refresh) : "missing from the catalog"}`);
    }
    if (pending.length > limit) console.log(`  ... ${pending.length - limit} more (pass --report for the full list)`);
    if (values.report) {
      const byTerm = new Map<string, number>();
      for (const miss of advisory) byTerm.set(`${miss.term} -> ${miss.expectedTarget}`, (byTerm.get(`${miss.term} -> ${miss.expectedTarget}`) ?? 0) + 1);
      for (const [term, count] of [...byTerm].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) console.log(`  advisory ${term}: ${count}`);
    }
    console.log(values.report ? "Report only: no model calls and no files written" : "Dry run: pass --write to call the model and write the catalog");
    return;
  }

  const maxUnits = values["max-units"] === undefined ? Infinity : Number(values["max-units"]);
  if (values["max-units"] !== undefined && (!Number.isSafeInteger(maxUnits) || maxUnits < 0)) throw new Error("--max-units must be a non-negative integer");
  if (!values.offline && pending.length > maxUnits) throw new Error(`Catalog plan exceeds --max-units (${pending.length} > ${maxUnits}); no model calls or artifact writes performed`);

  if (pending.length > 0 && !values.offline) {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) throw new Error("OPENROUTER_API_KEY is required to translate");
    const context = translationContext!;
    const rejected: string[] = [];
    const keptPrevious: string[] = [];
    const proseGlossaryMap = new Map([...Object.entries(context.glossary), ...glossary]);
    const proseGlossary = Object.fromEntries(expandUiGlossaryAliases(proseGlossaryMap));
    const proseUses = expandUiGlossaryUses(proseGlossaryMap, uses);
    const usesDigest = glossaryUsesDigestInput(proseUses);
    const glossaryFor = (key: string) => {
      const definition = getUiMessageDefinition(key);
      return definition ? Object.fromEntries(Object.entries(proseGlossary).filter(([term]) => definition.glossaryTerms.some((allowed) => allowed.toLowerCase() === term.toLowerCase()))) : proseGlossary;
    };
    const validateUnit = (unit: WorkUnit, target: string) => {
      const unitGlossary = glossaryFor(keyByHash.get(unit.hash)!);
      const result = validateSegment({
        source: unit.source, target, locale: context.locale, markup: unit.markup, html: true,
        glossary: unitGlossary, glossaryUses: proseUses,
      });
      const damage = catalogOutputDamage({ source: unit.source, target, locale: context.locale, glossary: unitGlossary, glossaryUses: proseUses });
      return { ...result, damage };
    };
    const implementation = await Promise.all(["ui-catalog.ts", "ui-catalog-checkpoint.mjs", "ui-catalog-guard.mjs", "engine.mjs", "locales.mjs", "validate.mjs", "dates.mjs", "markup.mjs"].map(async (file) =>
      createHash("sha256").update(await readFile(path.join(repoRoot, "scripts/translation", file))).digest("hex")));
    const checkpointContext = { schema: 1, locale: context.locale, glossary: proseGlossary,
      kinds: context.kinds, glosses: context.glosses, model: live.TRANSLATION_MODEL, approvedOverrides, implementation,
      ...(context.styleGuide ? { styleGuide: context.styleGuide.revision } : {}), ...(usesDigest ? { uses: usesDigest } : {}) };
    const checkpointKeyFor = (unit: WorkUnit) => catalogCheckpointKey({ ...checkpointContext, unit });
    const saved = checkpointPath ? await readCatalogCheckpoint(checkpointPath) : {};
    let resumed = 0;
    const remaining = pending.filter((unit) => {
      const target = acceptedCheckpointTarget(saved, checkpointKeyFor(unit), (candidate) => validateUnit(unit, candidate));
      if (target === null) return true;
      next[keyByHash.get(unit.hash)!] = target;
      resumed += 1;
      return false;
    });
    console.log(`Resume   ${resumed} accepted entries reused; ${remaining.length} require generation`);
    const contextual = remaining.filter((unit) => getUiMessageDefinition(keyByHash.get(unit.hash)!));
    const batches = [...planBatches(remaining.filter((unit) => !contextual.includes(unit))), ...contextual.map((unit) => [unit])];
    let processed = resumed;
    for (const [batchIndex, batch] of batches.entries()) {
      const batchGlossary = glossaryFor(keyByHash.get(batch[0].hash)!);
      console.log(`Batch    ${batchIndex + 1}/${batches.length} started (${batch.length} entries; ${processed}/${pending.length} processed)`);
      const verdicts = await translateBatchWithRetries({
        units: batch,
        locale: context.locale,
        glossary: batchGlossary,
        kinds: context.kinds,
        glosses: context.glosses,
        uses: proseUses,
        styleGuide: context.styleGuide,
        model: live.TRANSLATION_MODEL,
        apiKey,
      });
      for (const verdict of verdicts) {
        const checked = verdict.target.length === 0 ? null : validateUnit(verdict.unit, verdict.target);
        if (isBlocking(verdict.defects) || !checked || isBlocking(checked.defects) || checked.damage.length > 0) {
          const key = keyByHash.get(verdict.unit.hash)!;
          const reasons = [...new Set([...verdict.defects, ...(checked?.defects ?? [])])].join(", ");
          const detail = `${JSON.stringify(verdict.unit.source)} (${[reasons, checked?.damage.length ? describeDamage(checked.damage) : ""].filter(Boolean).join("; ")})`;
          const refresh = refreshByKey.get(key);
          if (refresh && next[key]) {
            kept.set(key, refresh);
            keptPrevious.push(detail);
          } else rejected.push(detail);
          continue;
        }
        next[keyByHash.get(verdict.unit.hash)!] = verdict.target;
        saved[checkpointKeyFor(verdict.unit)] = verdict.target;
      }
      processed += batch.length;
      if (checkpointPath) await writeCatalogCheckpoint(checkpointPath, saved);
      console.log(`Batch    ${batchIndex + 1}/${batches.length} finished (${processed}/${pending.length} processed; ${rejected.length} rejected)`);
    }
    console.log(`Model    ${pending.length - rejected.length - keptPrevious.length} translated, ${keptPrevious.length} rejected with previous text kept, ${rejected.length} rejected`);
    for (const line of keptPrevious) console.log(`  kept ${line}`);
    for (const line of rejected) console.log(`  ! ${line}`);
    if (rejected.length > 0) throw new Error(`Catalog generation rejected ${rejected.length} entries; existing artifacts were preserved`);
  }

  if (!values.offline) {
    const context = translationContext!;
    const validationMap = new Map([...Object.entries(context.glossary), ...glossary]);
    const expandedGlossary = expandUiGlossaryAliases(validationMap);
    const validationUses = expandUiGlossaryUses(validationMap, uses);
    for (const [key, target] of Object.entries(next)) {
      const definition = getUiMessageDefinition(key);
      const exactTarget = approvedOverrides[key] ?? definition?.glossaryTerms.map((term) => glossary.get(term)).find(Boolean) ?? glossary.get(key);
      const validationGlossary = definition ? Object.fromEntries([...expandedGlossary].filter(([term]) => definition.glossaryTerms.some((allowed) => allowed.toLowerCase() === term.toLowerCase()))) : Object.fromEntries(expandedGlossary);
      const result = validateSegment({ source: definition?.source ?? key, target, locale: context.locale, markup: catalogUsesVCode(definition?.source ?? key), html: true, exactTarget, glossary: validationGlossary, glossaryUses: validationUses, glossaryKinds: context.kinds });
      if (isBlocking(result.defects)) throw new Error(`Catalog validation failed for ${key}: ${result.defects.join(", ")}`);
      if (result.defects.length) console.log(`  QA ${JSON.stringify(key)}: ${result.defects.join(", ")}`);
    }
  }

  const sorted = Object.fromEntries(Object.entries(next)
    .map(([source, target]) => [source, target.replaceAll("\u2014", "\u2013")])
    .sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(catalogPath, `${JSON.stringify(sorted, null, 2)}\n`);
  await writeFile(inventoryPath, `${JSON.stringify(inventory, null, 2)}\n`);
  publications[localeCode] = {
    compiledAt: new Date().toISOString(),
    catalogDigest: getApprovedUiTranslationsDigest(sorted),
    approvedUiDigest: values.offline ? null : getApprovedUiTranslationsDigest(approvedOverrides),
    approvedUiSource: values.offline ? "offline-unverified" : "store",
    sourceInventoryDigest: createHash("sha256").update(JSON.stringify(inventory)).digest("hex"),
    ...nextPendingRefresh({ offline: values.offline, previous: publications[localeCode], computed: pendingRefresh, kept: [...kept.values()], catalog: sorted, uses: expandUiGlossaryUses(auditGlossary, uses) }),
    qaGlossaryMisses: getUiCatalogGlossaryMisses(sorted, auditGlossary, approvedOverrides, uses, localeCode),
    exactLabels: Object.fromEntries([...new Set([...Object.keys(UI_MESSAGE_DEFINITIONS), ...Object.keys(approvedOverrides)])].filter((key) => sorted[key]).map((key) => [key, {
      source: getUiMessageDefinition(key)?.source ?? key, target: sorted[key], targetDigest: createHash("sha256").update(sorted[key]).digest("hex"),
    }])),
  };
  await writeFile(publicationPath, `${JSON.stringify(publications, null, 2)}\n`);
  await mkdir(path.dirname(provenancePath), { recursive: true });
  const provenance = buildUiCatalogProvenance({ locale: localeCode, catalog: sorted, auditGlossary: values.offline ? null : auditGlossary, uses, recorded: recordedProvenance, kept });
  await writeFile(provenancePath, `${JSON.stringify(provenance, null, 2)}\n`);
  await writeFile(digestPath, `${JSON.stringify(Object.fromEntries(Object.entries(publications).map(([locale, publication]) => [locale, publication.catalogDigest])), null, 2)}\n`);
  await writeUiCatalogCoverage();
  await writeUiClientPacks();
  if (values.offline) console.log("Offline artifact: current human approvals and deployment have not been verified.");
  console.log(`Wrote    ${path.relative(repoRoot, catalogPath)} (${Object.keys(sorted).length} entries)`);
}

await main();
