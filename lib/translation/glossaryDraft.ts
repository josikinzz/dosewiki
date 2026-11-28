import "server-only";

import { callOpenRouterChat } from "../../scripts/lib/openrouter-sdk.mjs";
import { DEFAULT_MODEL } from "../../scripts/translation/engine.mjs";
import { resolveLocale, type TranslationLocale } from "../../scripts/translation/locales.mjs";
import { isBlocking, parseModelJson, validateSegment } from "../../scripts/translation/validate.mjs";
import type { PublicDataReadAdapter } from "../data/publicData.reads";
import { GLOSSARY_CATEGORIES, kindLabel } from "../../src/lib/glossary/glossaryCategories";
import { readGlossaryRows, upsertGlossaryRows, type GlossaryDraft, type TranslationGlossaryRow } from "./glossary";
import { loadGlossaryFamilies, type GlossaryFamily } from "./glossaryFamilies";
import { loadGlosses } from "./glossaryGloss";
import { collectGlossaryTerms, type GlossaryTerm } from "./glossaryTerms";
export { collectGlossaryTerms, type GlossaryTerm } from "./glossaryTerms";

function systemPromptFor(locale: TranslationLocale): string {
  const script = locale.scriptGate === "simplified" ? "\n2. Simplified characters only. Never a Traditional form." : "";
  return `You are compiling a ${locale.label} terminology list for dose.wiki, a harm-reduction encyclopedia about psychoactive substances.

Each input is a term as it appears on the site: an effect name, category or subcategory, a drug class or one of its aliases, a frequency label, a badge label, a harm-reduction word, a replication or gallery term, a site or index name, an article section heading, a route of administration, or a reagent name. Give the ${locale.label} term a reader in this field would use.

Each input comes with its kind, its family when known (an effect category and subcategory, or a scale such as the dose tiers or the duration stages), and an English definition when one exists. The terms of one family belong together: render them as a system, so that sibling terms share word-building where ${locale.label} allows. Where reference renderings of a family are given, they are fixed; build the new terms of that family the same way. The definition says which sense of the English word is meant.

Rules:
1. Return the term only. No explanation, no parenthetical gloss, no English echo.${script}
3. Keep Latin-script proper nouns and chemical names in Latin script.
4. Prefer the standard clinical or scientific term where one exists.
5. Two different English terms must not receive the same rendering. If two inputs are near-synonyms, render the distinction the English draws.
6. Numbers and units are copied exactly.`;
}

type ModelCall = { locale: TranslationLocale; apiKey: string; appTitle: string; userMessage: string; maxTokens: number };

async function askModel({ locale, apiKey, appTitle, userMessage, maxTokens }: ModelCall) {
  return callOpenRouterChat({
    apiKey,
    appTitle,
    model: DEFAULT_MODEL,
    systemPrompt: systemPromptFor(locale),
    userMessage,
    temperature: 0,
    maxTokens,
    reasoningEffort: "low",
    excludeReasoning: true,
  });
}

type DraftContext = {
  families: Readonly<Record<string, GlossaryFamily>>;
  definitions: ReadonlyMap<string, string>;
  references: ReadonlyMap<string, ReadonlyArray<readonly [string, string]>>;
};

const REFERENCES_PER_FAMILY = 6;

function familyLabel(family: GlossaryFamily): string {
  return family.subcategory ? `${family.category} > ${family.subcategory}` : family.category;
}

function familyKey(family: GlossaryFamily | undefined): string {
  return family ? JSON.stringify([family.category, family.subcategory]) : "";
}

function draftUserMessage(entries: readonly GlossaryTerm[], locale: TranslationLocale, context: DraftContext): string {
  const payload = Object.fromEntries(entries.map((entry, index) => {
    const family = context.families[entry.term];
    const definition = context.definitions.get(entry.term.toLowerCase());
    return [`t${index}`, {
      term: entry.term,
      kind: kindLabel(entry.kind),
      ...(family ? { family: familyLabel(family) } : {}),
      ...(definition ? { definition } : {}),
    }];
  }));
  const references: Record<string, Record<string, string>> = {};
  for (const entry of entries) {
    const family = context.families[entry.term];
    const siblings = context.references.get(familyKey(family));
    if (family && siblings && !references[familyLabel(family)]) references[familyLabel(family)] = Object.fromEntries(siblings);
  }
  const referenceBlock = Object.keys(references).length === 0 ? [] : [
    `Reference renderings already in the ${locale.label} glossary, by family. They are fixed; follow their word-building and do not return them:`,
    JSON.stringify(references, null, 1),
    "",
  ];
  return [
    `Translate each term into ${locale.label}. Terms that share a family belong together.`,
    "",
    ...referenceBlock,
    "Input JSON:",
    JSON.stringify(payload, null, 1),
    "",
    "Return ONLY a JSON object with the same keys, each mapped to the translated term as a plain string.",
  ].join("\n");
}

async function translateTermBatch(entries: readonly GlossaryTerm[], locale: TranslationLocale, apiKey: string, context: DraftContext): Promise<Array<{ entry: GlossaryTerm; target: string | null }>> {
  const userMessage = draftUserMessage(entries, locale, context);

  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await askModel({ locale, apiKey, appTitle: "dose.wiki glossary draft", userMessage, maxTokens: 8192 });
      const parsed = parseModelJson(response.content);
      if (parsed.ok && parsed.value) {
        const value = parsed.value;
        return entries.map((entry, index) => {
          const target = value[`t${index}`];
          return { entry, target: typeof target === "string" ? target : null };
        });
      }
    } catch (error) {
      if (attempt === 4) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 800 * 2 ** (attempt - 1)));
  }
  return entries.map((entry) => ({ entry, target: null }));
}

function collisionsIn(renderings: ReadonlyMap<string, string>): Array<[string, string[]]> {
  const byTarget = new Map<string, string[]>();
  for (const [term, target] of renderings) {
    const sources = byTarget.get(target);
    if (sources) sources.push(term);
    else byTarget.set(target, [term]);
  }
  return [...byTarget.entries()].filter(([, sources]) => sources.length > 1);
}

async function resolveCollisions(
  collisions: ReadonlyArray<[string, string[]]>,
  movableTerms: ReadonlySet<string>,
  locale: TranslationLocale,
  apiKey: string,
): Promise<Map<string, string>> {
  const resolved = new Map<string, string>();
  for (const [target, sources] of collisions) {
    const movable = sources.filter((term) => movableTerms.has(term));
    if (movable.length === 0) continue;
    const fixed = sources.filter((term) => !movable.includes(term));
    const response = await askModel({
      locale,
      apiKey,
      appTitle: "dose.wiki glossary collision",
      maxTokens: 2048,
      userMessage: [
        `These English terms all received the same ${locale.label} rendering "${target}", which loses a distinction the English makes:`,
        "",
        sources.map((term) => `- ${term}`).join("\n"),
        "",
        `Give each of these terms a distinct rendering: ${movable.join(", ")}.`,
        fixed.length > 0 ? `Leave "${fixed.join('", "')}" as "${target}"; that rendering is fixed.` : `One of them may keep "${target}".`,
        "",
        "Return ONLY a JSON object mapping each English term to its rendering.",
      ].join("\n"),
    });
    const parsed = parseModelJson(response.content);
    if (!parsed.ok || !parsed.value) continue;
    for (const term of movable) {
      const candidate = parsed.value[term];
      if (typeof candidate !== "string" || candidate.trim().length === 0) continue;
      if (isBlocking(validateSegment({ source: term, target: candidate, locale }).defects)) continue;
      resolved.set(term, candidate.trim());
    }
  }
  return resolved;
}

export type GlossaryDraftReport = {
  locale: string;
  universe: number;
  existing: number;
  drafted: number;
  flagged: Array<{ term: string; target: string; defects: string[] }>;
  failed: string[];
  collisions: Array<{ target: string; sources: string[] }>;
};

export type DraftGlossaryInput = {
  locale: string;
  reads: PublicDataReadAdapter;
  apiKey: string;
  onProgress?: (done: number, total: number) => void;
  dryRun?: boolean;
};

const BATCH = 40;
const CONCURRENCY = 16;

const KIND_ORDER = new Map(GLOSSARY_CATEGORIES.flatMap((category) => category.kinds).map((kind, index) => [kind, index]));

function compareKinds(a: string, b: string): number {
  const left = KIND_ORDER.get(a) ?? KIND_ORDER.size;
  const right = KIND_ORDER.get(b) ?? KIND_ORDER.size;
  return left - right || a.localeCompare(b);
}

function compareFamilies(a: GlossaryFamily | undefined, b: GlossaryFamily | undefined): number {
  if (!a || !b) return Number(!a) - Number(!b);
  if (a.category !== b.category) return a.category.localeCompare(b.category);
  if (a.subcategory === b.subcategory) return 0;
  if (a.subcategory === null) return -1;
  if (b.subcategory === null) return 1;
  return a.subcategory.localeCompare(b.subcategory);
}

function familyBatches(pending: readonly GlossaryTerm[], families: Readonly<Record<string, GlossaryFamily>>): GlossaryTerm[][] {
  const ordered = [...pending].sort((a, b) =>
    compareKinds(a.kind, b.kind) || compareFamilies(families[a.term], families[b.term]) || a.term.localeCompare(b.term));
  const groups: GlossaryTerm[][] = [];
  for (const entry of ordered) {
    const last = groups[groups.length - 1];
    const previous = last?.[0];
    if (last && previous && previous.kind === entry.kind && familyKey(families[previous.term]) === familyKey(families[entry.term])) last.push(entry);
    else groups.push([entry]);
  }
  const batches: GlossaryTerm[][] = [];
  let current: GlossaryTerm[] = [];
  for (const group of groups) {
    if (current.length + group.length <= BATCH) {
      current.push(...group);
      continue;
    }
    if (current.length > 0) batches.push(current);
    current = [];
    if (group.length <= BATCH) {
      current = [...group];
      continue;
    }
    const parts = Math.ceil(group.length / BATCH);
    const size = Math.ceil(group.length / parts);
    for (let start = 0; start < group.length; start += size) batches.push(group.slice(start, start + size));
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

function familyReferences(rows: readonly TranslationGlossaryRow[], families: Readonly<Record<string, GlossaryFamily>>): Map<string, Array<readonly [string, string]>> {
  const ranked = rows
    .filter((row) => families[row.term] && row.target.trim().length > 0)
    .sort((a, b) => Number(b.status === "approved") - Number(a.status === "approved") || a.term.localeCompare(b.term));
  const references = new Map<string, Array<readonly [string, string]>>();
  for (const row of ranked) {
    const key = familyKey(families[row.term]);
    const list = references.get(key) ?? [];
    if (list.length >= REFERENCES_PER_FAMILY) continue;
    list.push([row.term, row.target.trim()]);
    references.set(key, list);
  }
  return references;
}

export async function draftGlossary({ locale: code, reads, apiKey, onProgress, dryRun = false }: DraftGlossaryInput): Promise<GlossaryDraftReport> {
  const locale = resolveLocale(code);
  const universe = await collectGlossaryTerms(reads);
  const existingRows = await readGlossaryRows(code);
  const existing = new Set(existingRows.map((row) => row.term.toLowerCase()));
  const pending = universe.filter((entry) => !existing.has(entry.term.toLowerCase()));
  const report: GlossaryDraftReport = { locale: code, universe: universe.length, existing: universe.length - pending.length, drafted: 0, flagged: [], failed: [], collisions: [] };
  if (dryRun || pending.length === 0) return report;

  const [families, glosses] = await Promise.all([
    loadGlossaryFamilies(reads, [...pending, ...existingRows.map((row) => ({ term: row.term, kind: row.kind }))]),
    loadGlosses(),
  ]);
  const context: DraftContext = {
    families,
    definitions: new Map(Object.entries(glosses).filter(([, gloss]) => gloss.trim().length > 0).map(([term, gloss]) => [term.toLowerCase(), gloss.trim()])),
    references: familyReferences(existingRows, families),
  };
  const batches = familyBatches(pending, families);
  const results = new Map<string, { target: string; kind: string }>();
  let cursor = 0;
  let done = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, batches.length) }, async () => {
    while (cursor < batches.length) {
      const batch = batches[cursor];
      cursor += 1;
      for (const { entry, target } of await translateTermBatch(batch, locale, apiKey, context)) {
        const trimmed = target?.trim() ?? "";
        if (trimmed.length === 0) {
          report.failed.push(entry.term);
          continue;
        }
        const { defects } = validateSegment({ source: entry.term, target: trimmed, locale });
        if (isBlocking(defects)) report.flagged.push({ term: entry.term, target: trimmed, defects });
        results.set(entry.term, { target: trimmed, kind: entry.kind });
      }
      done += batch.length;
      onProgress?.(done, pending.length);
    }
  }));

  const renderings = () => new Map<string, string>([
    ...existingRows.map((row) => [row.term, row.target] as const),
    ...[...results].map(([term, record]) => [term, record.target] as const),
  ]);
  let collisions = collisionsIn(renderings());
  if (collisions.length > 0) {
    const resolved = await resolveCollisions(collisions, new Set(results.keys()), locale, apiKey);
    for (const [term, target] of resolved) {
      const record = results.get(term);
      if (record) results.set(term, { ...record, target });
    }
    collisions = collisionsIn(renderings());
  }
  report.collisions = collisions.map(([target, sources]) => ({ target, sources }));

  const drafts: GlossaryDraft[] = [...results].map(([term, record]) => ({ term, target: record.target, kind: record.kind }));
  report.drafted = await upsertGlossaryRows(code, drafts, { status: "draft", source: "model" });
  return report;
}
