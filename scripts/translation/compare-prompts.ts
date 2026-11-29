import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { DEFAULT_MODEL, planBatches, protectModelTokens, translateBatchWithRetries } from "./engine.mjs";
import type { BatchUsage, WorkUnit } from "./engine.mjs";
import type { GlossaryUse } from "./glossary-use.mjs";
import { buildBatchPrompt, resolveLocale } from "./locales.mjs";
import type { PromptContextKind, TranslationLocale } from "./locales.mjs";
import { nativeLocale } from "./native-prompts.mjs";
import { buildWorkUnits, segmentHash } from "./segment-manifest.mjs";
import type { Segment } from "./segment-manifest.mjs";
import type { PromptStyleGuide, PromptStyleExample } from "./style-guide.mjs";
import { DEFECT_CODES, isBlocking, validateSegment } from "./validate.mjs";

const USAGE = `Usage: bun run translate:compare-prompts -- --input=<file.json> --out=<dir> [options]
  --input=<path>    Sample file: { locale, segments: [{ id, source, contextKind?, markup? }], glossary, kinds, glosses, uses, styleGuide? }
  --out=<dir>       Output directory; must not exist yet
  --model=<id>      OpenRouter model (default: ${DEFAULT_MODEL})
  --limit=<n>       Use only the first n segments
  --seed=<n>        Seed for the blind A/B assignment (default: random, recorded in key.json)
  --dry-run         Print both prompts for the first batch; no model call, no files written
  --help            Print usage
Translates the same sample under the current English prompts ("english") and the native-language candidate ("native").
A real run needs OPENROUTER_API_KEY in the environment. No database access; writes only the output directory.`;

const CONTEXT_KINDS = new Set<PromptContextKind>(["article", "effect", "report", "library", "replication", "profile", "any"]);
const ARMS = ["english", "native"] as const;
type Arm = (typeof ARMS)[number];
const BATCHES_IN_FLIGHT = 4;

type InputSegment = { id: string; source: string; contextKind?: PromptContextKind; markup?: boolean; contextClass?: "safety" | "prose" };
type Sample = {
  locale: string;
  segments: InputSegment[];
  glossary: Record<string, string>;
  kinds: Record<string, string>;
  glosses: Record<string, string>;
  uses: Record<string, GlossaryUse>;
  styleGuide: PromptStyleGuide | null;
};
type ArmResult = { target: string; defects: string[]; glossaryMisses: string[]; attempts: number };

function fail(message: string): never {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringMap(value: unknown, field: string): Record<string, string> {
  if (value === undefined) return {};
  if (!isRecord(value) || Object.values(value).some((entry) => typeof entry !== "string")) fail(`${field} must map each term to a string`);
  return value as Record<string, string>;
}

function parseSample(raw: unknown): Sample {
  if (!isRecord(raw)) fail("the input must be a JSON object");
  if (typeof raw.locale !== "string") fail("the input needs a locale code");
  if (!Array.isArray(raw.segments) || raw.segments.length === 0) fail("the input needs a non-empty segments array");
  const ids = new Set<string>();
  const segments = raw.segments.map((entry, index): InputSegment => {
    if (!isRecord(entry) || typeof entry.id !== "string" || typeof entry.source !== "string" || !entry.source.trim()) {
      fail(`segments[${index}] needs a string id and a non-empty string source`);
    }
    if (ids.has(entry.id)) fail(`segment id ${entry.id} appears twice`);
    ids.add(entry.id);
    if (entry.contextKind !== undefined && !CONTEXT_KINDS.has(entry.contextKind as PromptContextKind)) {
      fail(`segments[${index}].contextKind must be one of ${[...CONTEXT_KINDS].join(", ")}`);
    }
    if (entry.contextClass !== undefined && entry.contextClass !== "safety" && entry.contextClass !== "prose") {
      fail(`segments[${index}].contextClass must be safety or prose`);
    }
    return {
      id: entry.id,
      source: entry.source,
      contextKind: entry.contextKind as PromptContextKind | undefined,
      markup: Boolean(entry.markup),
      contextClass: entry.contextClass as "safety" | "prose" | undefined,
    };
  });
  if (raw.uses !== undefined && !isRecord(raw.uses)) fail("uses must be an object keyed by term");
  let styleGuide: PromptStyleGuide | null = null;
  if (raw.styleGuide !== undefined && raw.styleGuide !== null) {
    if (!isRecord(raw.styleGuide)) fail("styleGuide must be { rules, examples }");
    const rules = raw.styleGuide.rules ?? [];
    const examples = raw.styleGuide.examples ?? [];
    if (!Array.isArray(rules) || rules.some((rule) => typeof rule !== "string")) fail("styleGuide.rules must be an array of strings");
    if (!Array.isArray(examples)) fail("styleGuide.examples must be an array");
    styleGuide = { rules, examples: examples as PromptStyleExample[], revision: "compare-input" };
  }
  return {
    locale: raw.locale,
    segments,
    glossary: stringMap(raw.glossary, "glossary"),
    kinds: stringMap(raw.kinds, "kinds"),
    glosses: stringMap(raw.glosses, "glosses"),
    uses: (raw.uses ?? {}) as Record<string, GlossaryUse>,
    styleGuide,
  };
}

function workUnitsFor(segments: readonly InputSegment[]): { units: WorkUnit[]; hashOf: Map<string, string> } {
  const hashOf = new Map(segments.map((segment) => [segment.id, segmentHash(segment.source)]));
  const asSegments: Segment[] = segments.map((segment) => ({
    slug: segment.id,
    path: segment.id,
    pointer: [segment.id],
    group: "compare",
    markup: Boolean(segment.markup),
    contextClass: segment.contextClass ?? "prose",
    hash: hashOf.get(segment.id),
    words: segment.source.trim().split(/\s+/).filter(Boolean).length,
    source: segment.source,
  }));
  const kindByHash = new Map<string, PromptContextKind>();
  for (const segment of segments) {
    const hash = hashOf.get(segment.id);
    if (segment.contextKind && !kindByHash.has(hash)) kindByHash.set(hash, segment.contextKind);
  }
  const units = buildWorkUnits(asSegments).map((unit) => (kindByHash.has(unit.hash) ? { ...unit, contextKind: kindByHash.get(unit.hash) } : unit));
  return { units, hashOf };
}

function promptFor(locale: TranslationLocale, batch: readonly WorkUnit[], sample: Sample): string {
  const payloadUnits = batch.map((unit, index) => ({
    ...unit,
    originalSource: unit.source,
    source: protectModelTokens(unit.source, { locale }).source,
    id: `s${index}`,
  }));
  return buildBatchPrompt(locale, payloadUnits, {
    glossary: sample.glossary,
    glosses: sample.glosses,
    kinds: sample.kinds,
    uses: sample.uses,
    styleGuide: sample.styleGuide,
  });
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

async function runArm(locale: TranslationLocale, batches: WorkUnit[][], sample: Sample, model: string, apiKey: string) {
  const results = new Map<string, ArmResult>();
  const usage = { prompt: 0, completion: 0, requests: 0 };
  let cursor = 0;
  const worker = async () => {
    while (cursor < batches.length) {
      const batch = batches[cursor];
      cursor += 1;
      const verdicts = await translateBatchWithRetries({
        units: batch,
        locale,
        glossary: sample.glossary,
        glosses: sample.glosses,
        kinds: sample.kinds,
        uses: sample.uses,
        styleGuide: sample.styleGuide,
        model,
        apiKey,
        onUsage: (step: BatchUsage) => {
          usage.prompt += step.prompt;
          usage.completion += step.completion;
          usage.requests += 1;
        },
      });
      for (const verdict of verdicts) {
        const evaluation = verdict.target
          ? validateSegment({ source: verdict.unit.source, target: verdict.target, locale, glossary: sample.glossary, glossaryUses: sample.uses, markup: verdict.unit.markup })
          : { defects: verdict.defects, details: verdict.details };
        const misses = evaluation.details.glossaryMisses;
        results.set(verdict.unit.hash, {
          target: verdict.target,
          defects: evaluation.defects,
          glossaryMisses: Array.isArray(misses) ? misses.map(String) : [],
          attempts: verdict.attempts,
        });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(BATCHES_IN_FLIGHT, batches.length) }, worker));
  return { results, usage };
}

function markdownQuote(text: string): string {
  return text.split("\n").map((line) => `> ${line}`).join("\n");
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      input: { type: "string" },
      out: { type: "string" },
      model: { type: "string", default: DEFAULT_MODEL },
      limit: { type: "string" },
      seed: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
    allowPositionals: false,
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }
  if (!values.input) fail("--input is required. Run with --help for usage.");
  const dryRun = values["dry-run"];
  const outDir = values.out ? path.resolve(values.out) : null;
  if (!dryRun && !outDir) fail("--out is required for a real run");
  if (outDir && existsSync(outDir)) fail(`${outDir} already exists; choose a new output directory`);
  const limit = values.limit === undefined ? null : Number(values.limit);
  if (limit !== null && (!Number.isInteger(limit) || limit < 1)) fail("--limit must be a positive integer");
  const seed = values.seed === undefined ? Math.floor(Math.random() * 2 ** 31) : Number(values.seed);
  if (!Number.isInteger(seed)) fail("--seed must be an integer");

  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(path.resolve(values.input), "utf8"));
  } catch (error) {
    fail(`could not read ${values.input}: ${error instanceof Error ? error.message : String(error)}`);
  }
  const sample = parseSample(raw);
  const segments = limit ? sample.segments.slice(0, limit) : sample.segments;
  const english = resolveLocale(sample.locale);
  const native = nativeLocale(sample.locale);
  if (!native) fail(`no native-language prompt candidate exists for ${sample.locale}`);
  const locales: Record<Arm, TranslationLocale> = { english, native };

  const { units, hashOf } = workUnitsFor(segments);
  const batches = planBatches(units);

  console.log(`Locale        ${english.code} (${english.label})`);
  console.log(`Model         ${values.model}`);
  console.log(`Segments      ${segments.length} (${units.length} unique) in ${batches.length} batches per arm`);

  if (dryRun) {
    for (const arm of ARMS) {
      console.log(`\n===== ${arm}: system prompt =====\n${locales[arm].systemPrompt}`);
      console.log(`\n===== ${arm}: user message, batch 1 =====\n${promptFor(locales[arm], batches[0], sample)}`);
    }
    console.log("\nDry run: no model calls made, no files written.");
    return;
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) fail("OPENROUTER_API_KEY is not set. Export it in this shell before a real run (a --dry-run needs no key).");

  const runs = Object.fromEntries(
    await Promise.all(ARMS.map(async (arm) => [arm, await runArm(locales[arm], batches, sample, values.model, apiKey)] as const)),
  ) as Record<Arm, Awaited<ReturnType<typeof runArm>>>;

  const random = seededRandom(seed);
  const key: Record<string, { A: Arm; B: Arm }> = {};
  const rows = segments.map((segment) => {
    const hash = hashOf.get(segment.id);
    const byArm = Object.fromEntries(ARMS.map((arm) => [arm, runs[arm].results.get(hash) ?? null])) as Record<Arm, ArmResult | null>;
    key[segment.id] = random() < 0.5 ? { A: "english", B: "native" } : { A: "native", B: "english" };
    return { id: segment.id, source: segment.source, contextKind: segment.contextKind ?? null, ...byArm };
  });

  const summary = Object.fromEntries(
    ARMS.map((arm) => {
      const results = [...units].map((unit) => runs[arm].results.get(unit.hash)).filter(Boolean);
      const blocking = results.flatMap((result) => result.defects.filter((code) => isBlocking([code])));
      const byCode = Object.fromEntries([...new Set(blocking)].sort().map((code) => [code, blocking.filter((entry) => entry === code).length]));
      return [arm, {
        segments: results.length,
        blockingSegments: results.filter((result) => isBlocking(result.defects)).length,
        blockingDefects: blocking.length,
        blockingDefectsByCode: byCode,
        glossaryMisses: results.reduce((total, result) => total + result.glossaryMisses.length, 0),
        glossaryMissSegments: results.filter((result) => result.defects.includes(DEFECT_CODES.GLOSSARY_MISS)).length,
        attempts: results.reduce((total, result) => total + result.attempts, 0),
        requests: runs[arm].usage.requests,
        promptTokens: runs[arm].usage.prompt,
        completionTokens: runs[arm].usage.completion,
      }];
    }),
  );

  const markdown = [
    `# Prompt comparison: ${english.label}`,
    "",
    `${rows.length} segments. Each segment shows the English source, then two translations labelled A and B. Which prompt produced A or B changes from segment to segment; the key is kept in a separate file.`,
    "",
    ...rows.flatMap((row, index) => {
      const assignment = key[row.id];
      return [
        `## ${index + 1}. ${row.id}`,
        "",
        "English",
        "",
        markdownQuote(row.source),
        "",
        "A",
        "",
        markdownQuote(row[assignment.A]?.target || "(no output)"),
        "",
        "B",
        "",
        markdownQuote(row[assignment.B]?.target || "(no output)"),
        "",
      ];
    }),
  ].join("\n");

  await mkdir(outDir, { recursive: true });
  const run = { locale: english.code, model: values.model, segments: rows.length, createdAt: new Date().toISOString() };
  await writeFile(path.join(outDir, "comparison.json"), `${JSON.stringify({ ...run, rows }, null, 2)}\n`);
  await writeFile(path.join(outDir, "comparison.md"), markdown);
  await writeFile(path.join(outDir, "key.json"), `${JSON.stringify({ seed, key }, null, 2)}\n`);
  await writeFile(path.join(outDir, "summary.json"), `${JSON.stringify({ ...run, arms: summary }, null, 2)}\n`);

  for (const arm of ARMS) {
    const entry = summary[arm];
    console.log(`${arm.padEnd(8)} ${entry.blockingSegments} blocking segments, ${entry.glossaryMisses} glossary misses, ${entry.attempts} attempts, ${entry.promptTokens} in / ${entry.completionTokens} out tokens`);
  }
  console.log(`Wrote ${outDir} (give the reviewer comparison.md only; key.json reveals the arms)`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
