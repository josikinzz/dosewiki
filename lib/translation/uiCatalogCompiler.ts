import { createHash } from "node:crypto";
import { getUiMessageDefinition, UI_MESSAGE_ALIASES, UI_MESSAGE_DEFINITIONS } from "../../src/i18n/uiMessageDefinitions";
import { UI_MESSAGE_SEEDS } from "../../src/i18n/uiMessageSeeds";
import { carriesRendering, termApplies, type GlossaryUse, type GlossaryUses } from "../../scripts/translation/glossary-use.mjs";

export type UiCatalogGlossaryMiss = { catalogKey: string; term: string; expectedTarget: string; humanApproved: boolean };
export type UiCatalogRefreshReason = "glossary-rename" | "source-changed";
export type UiCatalogPendingRefresh = {
  catalogKey: string;
  reason: UiCatalogRefreshReason;
  term: string | null;
  previousTarget: string | null;
  expectedTarget: string | null;
};
export type UiCatalogEntryProvenance = { source?: string; terms?: Record<string, string> };
export type UiCatalogProvenance = { schema: 1; locale: string; entries: Record<string, UiCatalogEntryProvenance> };

export function uiCatalogSourceDigest(source: string): string {
  return createHash("sha256").update(source).digest("hex").slice(0, 16);
}

export function expandUiGlossaryAliases(glossary: ReadonlyMap<string, string>): Map<string, string> {
  const expanded = new Map(glossary);
  const folded = new Map([...glossary].map(([term, target]) => [term.toLowerCase(), target]));
  for (const definition of Object.values(UI_MESSAGE_DEFINITIONS)) {
    const target = (definition.glossaryTerms as readonly string[]).map((term) => folded.get(term.toLowerCase())).find(Boolean);
    if (!target) continue;
    for (const term of definition.glossaryTerms) {
      if (!folded.has(term.toLowerCase())) expanded.set(term, target);
    }
  }
  return expanded;
}

export function expandUiGlossaryUses(glossary: ReadonlyMap<string, string>, uses: GlossaryUses = {}): Record<string, GlossaryUse> {
  const folded = new Map(Object.entries(uses).map(([term, use]) => [term.toLowerCase(), use]));
  const expanded: Record<string, GlossaryUse> = {};
  if (folded.size === 0) return expanded;
  for (const term of glossary.keys()) {
    const use = folded.get(term.toLowerCase());
    if (use) expanded[term] = use;
  }
  const known = new Set([...glossary.keys()].map((term) => term.toLowerCase()));
  for (const definition of Object.values(UI_MESSAGE_DEFINITIONS)) {
    const terms = definition.glossaryTerms as readonly string[];
    const source = terms.find((term) => known.has(term.toLowerCase()));
    const use = source === undefined ? undefined : folded.get(source.toLowerCase());
    if (!use) continue;
    for (const term of terms) {
      if (!known.has(term.toLowerCase()) && !expanded[term]) expanded[term] = use;
    }
  }
  return expanded;
}

export function getUiCatalogGlossaryMisses(
  catalog: Readonly<Record<string, string>>,
  glossary: ReadonlyMap<string, string>,
  approvedOverrides: Readonly<Record<string, string>> = {},
  uses: GlossaryUses = {},
  locale: string | null = null,
): UiCatalogGlossaryMiss[] {
  const expandedUses = expandUiGlossaryUses(glossary, uses);
  const entries = [...expandUiGlossaryAliases(glossary)].filter(([, target]) => target.trim()).map(([term, target]) => ({ term, target, use: expandedUses[term] }));
  const misses: UiCatalogGlossaryMiss[] = [];
  for (const [key, target] of Object.entries(catalog)) {
    if (getUiMessageDefinition(key) || UI_MESSAGE_ALIASES[key]) continue;
    const reported = new Set<string>();
    for (const entry of entries) {
      if (termApplies(key, entry.term, entry.use) && !carriesRendering(target, entry.target, entry.use, { locale }) && !reported.has(entry.target)) {
        reported.add(entry.target);
        misses.push({ catalogKey: key, term: entry.term, expectedTarget: entry.target, humanApproved: Boolean(approvedOverrides[key]) });
      }
    }
  }
  return misses;
}

type AuditEntry = { term: string; target: string; use: GlossaryUses[string] | undefined };

function auditEntriesOf(glossary: ReadonlyMap<string, string>, uses: GlossaryUses = {}): AuditEntry[] {
  const expandedUses = expandUiGlossaryUses(glossary, uses);
  return [...expandUiGlossaryAliases(glossary)].filter(([, target]) => target.trim()).map(([term, target]) => ({ term, target, use: expandedUses[term] }));
}

function provenanceOf(key: string, entries: readonly AuditEntry[]): UiCatalogEntryProvenance | null {
  const definition = getUiMessageDefinition(key);
  if (definition) return { source: uiCatalogSourceDigest(definition.source) };
  const terms: Record<string, string> = {};
  for (const entry of entries) if (termApplies(key, entry.term, entry.use)) terms[entry.term] = entry.target;
  return Object.keys(terms).length ? { terms } : null;
}

function refreshFor(
  key: string,
  target: string,
  current: UiCatalogEntryProvenance | null,
  recorded: UiCatalogEntryProvenance | undefined,
  changedSinceLastCompile: ReadonlySet<string> | null,
  uses: Record<string, GlossaryUse>,
  locale: string,
): UiCatalogPendingRefresh | null {
  if (!current) return null;
  if (current.source !== undefined) {
    return recorded?.source !== undefined && recorded.source !== current.source
      ? { catalogKey: key, reason: "source-changed", term: null, previousTarget: null, expectedTarget: null }
      : null;
  }
  if (!recorded && !changedSinceLastCompile) return null;
  for (const [term, rendering] of Object.entries(current.terms ?? {})) {
    const previous = recorded ? recorded.terms?.[term] : undefined;
    const changed = recorded ? previous !== undefined && previous !== rendering : changedSinceLastCompile!.has(term);
    if (changed && !carriesRendering(target, rendering, uses[term], { locale })) {
      return { catalogKey: key, reason: "glossary-rename", term, previousTarget: previous || null, expectedTarget: rendering };
    }
  }
  return null;
}

export function compileUiCatalog(input: {
  locale: string;
  keys: Iterable<string>;
  existing: Readonly<Record<string, string>>;
  glossary: ReadonlyMap<string, string>;
  auditGlossary?: ReadonlyMap<string, string>;
  uses?: GlossaryUses;
  approvedOverrides: Readonly<Record<string, string>>;
  seed?: ReadonlyMap<string, string>;
  provenance?: UiCatalogProvenance | null;
  changedSinceLastCompile?: ReadonlySet<string> | null;
}): {
  catalog: Record<string, string>;
  pending: string[];
  pendingRefresh: UiCatalogPendingRefresh[];
  glossaryMisses: UiCatalogGlossaryMiss[];
} {
  const catalog: Record<string, string> = {};
  const pending: string[] = [];
  const refreshByKey = new Map<string, UiCatalogPendingRefresh>();
  const auditGlossary = input.auditGlossary ?? input.glossary;
  const entries = auditEntriesOf(auditGlossary, input.uses);
  const expandedUses = expandUiGlossaryUses(auditGlossary, input.uses);
  const changedSinceLastCompile = input.provenance ? null : input.changedSinceLastCompile ?? null;
  const foldedGlossary = new Map([...input.glossary].map(([term, target]) => [term.toLocaleLowerCase("en-US"), target]));
  const keys = new Set([...input.keys, ...Object.keys(UI_MESSAGE_DEFINITIONS)]);
  for (const key of keys) {
    const definition = getUiMessageDefinition(key);
    const terms = definition?.glossaryTerms ?? [key];
    const glossaryTarget = terms.map((term) => input.glossary.get(term) ?? foldedGlossary.get(term.toLocaleLowerCase("en-US"))).find(Boolean);
    const approved = input.approvedOverrides[key];
    const target = approved || glossaryTarget || input.existing[key]
      || UI_MESSAGE_SEEDS[input.locale]?.[key] || input.seed?.get(key);
    if (!target) {
      pending.push(key);
      continue;
    }
    catalog[key] = target;
    if (UI_MESSAGE_ALIASES[key]) continue;
    const current = provenanceOf(key, entries);
    const refresh = approved || glossaryTarget ? null
      : refreshFor(key, target, current, input.provenance?.entries[key], changedSinceLastCompile, expandedUses, input.locale);
    if (refresh) refreshByKey.set(key, refresh);
  }
  for (const [literal, id] of Object.entries(UI_MESSAGE_ALIASES)) {
    if (catalog[id]) catalog[literal] = catalog[id];
  }
  const glossaryMisses = getUiCatalogGlossaryMisses(catalog, auditGlossary, input.approvedOverrides, input.uses, input.locale);
  return { catalog, pending: [...pending, ...refreshByKey.keys()], pendingRefresh: [...refreshByKey.values()], glossaryMisses };
}

export function buildUiCatalogProvenance(input: {
  locale: string;
  catalog: Readonly<Record<string, string>>;
  auditGlossary: ReadonlyMap<string, string> | null;
  uses?: GlossaryUses;
  recorded?: UiCatalogProvenance | null;
  kept: ReadonlyMap<string, UiCatalogPendingRefresh>;
}): UiCatalogProvenance {
  const entries = input.auditGlossary ? auditEntriesOf(input.auditGlossary, input.uses) : null;
  const out: Record<string, UiCatalogEntryProvenance> = {};
  for (const key of Object.keys(input.catalog).sort((a, b) => a.localeCompare(b))) {
    if (UI_MESSAGE_ALIASES[key]) continue;
    if (!entries) {
      const carried = input.recorded?.entries[key] ?? provenanceOf(key, []) ?? undefined;
      if (carried) out[key] = carried;
      continue;
    }
    const current = provenanceOf(key, entries) ?? undefined;
    const refresh = input.kept.get(key);
    const entry = refresh ? keepStaleProvenance(current, input.recorded?.entries[key], refresh) : current;
    if (entry) out[key] = entry;
  }
  return { schema: 1, locale: input.locale, entries: out };
}

function keepStaleProvenance(
  current: UiCatalogEntryProvenance | undefined,
  recorded: UiCatalogEntryProvenance | undefined,
  refresh: UiCatalogPendingRefresh,
): UiCatalogEntryProvenance | undefined {
  if (recorded) return recorded;
  if (!current) return current;
  if (refresh.reason === "source-changed") return { ...current, source: "" };
  return refresh.term ? { ...current, terms: { ...current.terms, [refresh.term]: "" } } : current;
}

export function parseUiCatalogProvenance(value: unknown, locale: string): UiCatalogProvenance | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Partial<UiCatalogProvenance>;
  if (candidate.schema !== 1 || candidate.locale !== locale || !candidate.entries || typeof candidate.entries !== "object") {
    throw new Error(`UI catalog provenance for ${locale} has an unknown shape`);
  }
  return candidate as UiCatalogProvenance;
}
