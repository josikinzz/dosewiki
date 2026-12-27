import "server-only";

import { CORPORA } from "../../scripts/translation/corpora.mjs";
import { extractSegments } from "../../scripts/translation/segment-manifest.mjs";
import { stripMarkup } from "../../scripts/translation/markup.mjs";
import { mentionsTerm, termFragments } from "../../scripts/translation/term-match.mjs";
import { EFFECT_CATEGORY_DEFINITIONS } from "../../src/data/effectCategoryDefinitions";
import chemicalIndex from "@data/substances/chemicalIndexManual.json";
import psychoactiveIndex from "@data/substances/psychoactiveIndexManual.json";
import { resolveSubcategory, SUBCATEGORY_LABELS } from "../../src/data/subjectiveEffectSubcategories";
import { DOSE_TIERS, DURATION_STAGES } from "../../src/features/article/components/sections/dosageDurationLabels";
import { buildEffectArticleModel, EFFECT_ARTICLE_SECTION_TITLES, type SubjectiveEffectArticle } from "../../src/features/effects/articleSectionModel";
import { FLAT_CATEGORIES, PARENT_CATEGORIES, TABS } from "../../src/features/effects/pages/effectsIndexConfig";
import { buildGalleryBrowseUrl, type GalleryBrowseState } from "../../src/features/replications/galleryUrlState";
import { MEDIA_LABEL, MEDIA_OPTIONS, TAXONOMY_FILTER_CHIP_LABELS, TAXONOMY_FILTER_LABELS, TAXONOMY_FILTER_OPTIONS } from "../../src/features/replications/replicationVocabulary";
import { GLOSSARY_USAGE_COVERAGE, type GlossaryUsageMap, type GlossaryUsageNode, type GlossaryUsageResponse } from "../../src/lib/glossary/glossaryUsage";
import type { SubstanceArticle } from "../../src/schema/substance/article";
import { getSubstanceSectionManifestEntries } from "../../src/schema/substance/sectionCatalog";
import { effectIndexViewPath } from "../../src/utils/indexViewRoutes";
import { publicHref } from "../../src/utils/publicHref";
import { getPublicRoutePath } from "../../src/utils/publicRouteIdentity";
import { getPublicDataReadAdapter, type PublicDataReadAdapter } from "../data/publicData.reads";
import { getPublicEffectArticles } from "../data/publicData.effects";
import { getPublishedEffectIndexArticles } from "../data/publicData.articles";
import { PUBLIC_DATA_CACHE_TAGS, PUBLIC_SUBSTANCE_CONTENT_TAG } from "../data/publicData.cacheTags";
import { publicDataCache } from "../data/publicData.cache";
import { resolveRuntimePostgresTarget } from "../postgres/runtime/target";

const PAGE_SIZE = 40;
const CACHE_TTL_MS = 5 * 60 * 1000;
const REFRESH_RETRY_MS = 60 * 1000;
const sections = getSubstanceSectionManifestEntries();
const subcategoryLabels = new Set(SUBCATEGORY_LABELS);
const normalize = (text: string) => text.trim().toLocaleLowerCase("en-US").replace(/\s+/g, " ");
const addNormalizedLabelVariants = (target: Set<string>, label: string) => {
  const normalized = normalize(label);
  if (normalized) target.add(normalized);
  const stripped = normalize(label.replace(/^\d+\.\s+/, ""));
  if (stripped) target.add(stripped);
};
const STATIC_SUBSTANCE_LABELS = (() => {
  const labels = new Set<string>();
  for (const section of sections) {
    if (section.public.visible && section.public.toc) addNormalizedLabelVariants(labels, section.label);
  }
  for (const label of SUBCATEGORY_LABELS) addNormalizedLabelVariants(labels, label);
  for (const tier of DOSE_TIERS) addNormalizedLabelVariants(labels, tier.label);
  for (const stage of DURATION_STAGES) addNormalizedLabelVariants(labels, stage.label);
  return labels;
})();
const STATIC_EFFECT_LABELS = (() => {
  const labels = new Set<string>();
  for (const title of Object.values(EFFECT_ARTICLE_SECTION_TITLES)) addNormalizedLabelVariants(labels, title);
  return labels;
})();
const words = (text: string) => normalize(text).match(/[\p{L}\p{N}]+/gu) ?? [];
const extractAsciiQueryStems = (term: string): string[] | undefined => {
  const stems = [...new Set(termFragments(term).flatMap((fragment) => words(fragment)))];
  if (stems.length === 0 || stems.some((stem) => /[^\x20-\x7e]/.test(stem))) return undefined;
  return stems;
};
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const present = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.some(present);
  if (record(value)) return Object.values(value).some(present);
  return value != null && value !== "" && value !== false;
};

type IndexedNode = GlossaryUsageNode & { text: string; prose?: string; segment?: { hash: string; english: string } };
export type GlossaryUsageIndex = {
  nodes: IndexedNode[];
  labels: Map<string, number[]>;
  postings: Map<string, number[]>;
  keys?: string[];
};

function addNode(index: GlossaryUsageIndex, seen: Set<string>, node: GlossaryUsageNode, text: string, hash?: string) {
  if (seen.has(node.id) || !text.trim()) return;
  seen.add(node.id);
  const position = index.nodes.push({ ...node, text: normalize(text), ...(node.kind === "label" ? {} : { prose: text }), ...(hash ? { segment: { hash, english: text.replace(/\s+/g, " ").trim() } } : {}) }) - 1;
  const keys = node.kind === "label"
    ? new Set([normalize(text), normalize(text.replace(/^\d+\.\s+/, ""))])
    : new Set(words(text));
  const lookup = node.kind === "label" ? index.labels : index.postings;
  for (const key of keys) {
    const positions = lookup.get(key);
    if (positions) positions.push(position);
    else lookup.set(key, [position]);
  }
}

export type GlossaryUsageReads = Pick<
  PublicDataReadAdapter,
  "getPublicSubstanceDocuments" | "getPublicEffectArticles" | "getPublishedEffectIndexArticles"
>;

export async function buildGlossaryUsageIndex(reads: GlossaryUsageReads): Promise<GlossaryUsageIndex> {
  const index: GlossaryUsageIndex = { nodes: [], labels: new Map(), postings: new Map() };
  const seen = new Set<string>();
  const add = (id: string, href: string, title: string, context: string, text: string, kind: GlossaryUsageNode["kind"] = "label", hash?: string) =>
    addNode(index, seen, { id, href, title, context, kind }, text, hash);

  for (const tab of TABS) add(`effects:tab:${tab.id}`, effectIndexViewPath(tab.id), "Subjective Effect Index", `Tab: ${tab.label}`, tab.label);
  for (const category of EFFECT_CATEGORY_DEFINITIONS) {
    const href = publicHref.effectCategory(category.slug);
    add(`effect-category:${category.slug}`, href, category.name, "Category heading", category.name);
    add(`effect-category:${category.slug}:description`, href, category.name, "Category introduction", category.description, "content");
  }
  for (const category of PARENT_CATEGORIES) {
    const href = publicHref.effects();
    add(`effects:parent:${category.key}`, href, "Subjective Effect Index", `Panel: ${category.displayTitle ?? category.title}`, category.displayTitle ?? category.title);
    for (const child of category.subcategories) {
      if (child.title) add(`effects:subheading:${child.key}`, href, "Subjective Effect Index", `${category.displayTitle ?? category.title} > ${child.title}`, child.title);
    }
  }
  for (const category of FLAT_CATEGORIES) add(`effects:flat:${category.key}`, publicHref.effectCategory(category.routeSlug), category.title, "Effect category panel", category.title);
  for (const category of psychoactiveIndex.categories) {
    const href = publicHref.classification("psychoactive", category.label);
    add(`substances:class:${category.key}`, href, "Substance index", `Class: ${category.label}`, category.label);
    for (const section of category.sections) add(`substances:group:${category.key}:${section.key}`, href, "Substance index", `${category.label} > ${section.label}`, section.label);
  }
  for (const category of chemicalIndex.classes) {
    const href = publicHref.classification("chemical", category.key);
    add(`chemical:${category.key}`, href, category.label, "Chemical class heading", category.label);
    for (const alias of category.aliases) add(`chemical:${category.key}:alias:${normalize(alias)}`, href, category.label, `Chemical class alias: ${alias}`, alias);
  }
  for (const key of Object.keys(TAXONOMY_FILTER_OPTIONS) as Array<keyof typeof TAXONOMY_FILTER_OPTIONS>) {
    const label = TAXONOMY_FILTER_LABELS[key];
    const chipLabel = TAXONOMY_FILTER_CHIP_LABELS[key];
    add(`replications:filter:${key}`, buildGalleryBrowseUrl(), "Replication Gallery", `Filter: ${label}`, label);
    if (chipLabel !== label) add(`replications:chip:${key}`, buildGalleryBrowseUrl(), "Replication Gallery", `Active filter: ${chipLabel}`, chipLabel);
    for (const option of TAXONOMY_FILTER_OPTIONS[key]) {
      if (option.value === "all") continue;
      const href = buildGalleryBrowseUrl({ [key]: option.value } as Partial<GalleryBrowseState>);
      add(`replications:filter:${key}:${option.value}`, href, "Replication Gallery", `${label}: ${option.label}`, option.label);
    }
  }
  add("replications:filter:media", buildGalleryBrowseUrl(), "Replication Gallery", `Filter: ${MEDIA_LABEL}`, MEDIA_LABEL);
  for (const option of MEDIA_OPTIONS) {
    add(`replications:filter:media:${option.value}`, buildGalleryBrowseUrl({ type: option.value as GalleryBrowseState["type"] }), "Replication Gallery", `${MEDIA_LABEL}: ${option.label}`, option.label);
  }

  const [substances, effects, articles] = await Promise.all([
    reads.getPublicSubstanceDocuments(), reads.getPublicEffectArticles(), reads.getPublishedEffectIndexArticles(),
  ]);
  for (const substance of substances) {
    const href = publicHref.substance(substance.slug);
    const title = substance.title;
    const source: Record<string, unknown> = { slug: substance.slug };
    for (const section of sections) {
      if (!section.public.visible && section.id !== "summary") continue;
      for (const field of section.articleFields) source[field] = substance[field as keyof typeof substance];
      if (section.public.toc && section.articleFields.some((field) => present(source[field])) && (!section.public.isPresent || section.public.isPresent(substance as unknown as SubstanceArticle))) {
        add(`substance:${substance.slug}:heading:${section.id}`, `${href}#${section.id}`, title, `Section heading: ${section.label}`, section.label);
      }
    }
    for (const segment of extractSegments({ items: [source] }, CORPORA.substances).segments) {
      const section = sections.find((entry) => entry.public.visible && entry.articleFields.includes(segment.group as never));
      const destination = section?.public.toc ? `${href}#${section.id}` : href;
      add(`substance:${substance.slug}:field:${segment.path}`, destination, title, `Field: ${segment.path}`, stripMarkup(segment.source), "content", segment.hash);
    }
    const walkHeadings = (value: unknown, path: string[]) => {
      if (!record(value)) return;
      for (const [key, child] of Object.entries(value)) {
        if (!record(child)) continue;
        const label = resolveSubcategory(key).label;
        if (subcategoryLabels.has(label) && present(child)) add(`substance:${substance.slug}:heading:${[...path, key].join("/")}`, `${href}#subjective-effects`, title, `Subjective Effects > ${label}`, label);
        walkHeadings(child, [...path, key]);
      }
    };
    walkHeadings(substance.subjective_effects, ["subjective_effects"]);
    for (const [group, list, field] of [["dosage", DOSE_TIERS, "dose_ranges"], ["duration", DURATION_STAGES, "stages"]] as const) {
      const value = substance[group];
      if (!record(value) || !Array.isArray(value.routes)) continue;
      value.routes.forEach((route, routeIndex) => {
        if (!record(route) || !record(route[field])) return;
        const ranges = route[field];
        for (const tier of list) {
          if (present(ranges[tier.key])) add(`substance:${substance.slug}:${group}:${routeIndex}:${tier.key}`, `${href}#dosage-duration`, title, `${group === "dosage" ? "Dosage" : "Duration"} > ${String(route.route ?? routeIndex + 1)} > ${tier.label}`, tier.label);
        }
      });
    }
  }
  for (const effect of effects) {
    const href = publicHref.effect(effect.slug);
    add(`effect:${effect.slug}:name`, href, effect.name, "Effect name", effect.name);
    const source = { slug: effect.slug, name: effect.name, summary: effect.summary, description_raw: effect.description_raw, analysis_raw: effect.analysis_raw, style_variations_raw: effect.style_variations_raw, personal_commentary_raw: effect.personal_commentary_raw };
    for (const segment of extractSegments({ items: [source] }, CORPORA.effects).segments) {
      if (segment.group === "name") continue;
      add(`effect:${effect.slug}:field:${segment.path}`, href, effect.name, `Field: ${segment.path}`, stripMarkup(segment.source), "content", segment.hash);
    }
    for (const section of buildEffectArticleModel({ effect: effect as SubjectiveEffectArticle }).sections) {
      const label = EFFECT_ARTICLE_SECTION_TITLES[section.kind];
      add(`effect:${effect.slug}:heading:${section.id}`, `${href}#${section.id}`, effect.name, `Section: ${label}`, label);
    }
  }
  for (const article of articles) {
    if (article.publication_status !== "published" || article.kind === "blog") continue;
    const href = getPublicRoutePath({ family: "article", params: { slug: article.slug } });
    const source = { slug: article.slug, title: article.title, shortDescription: article.shortDescription, body_raw: article.body_raw };
    for (const segment of extractSegments({ items: [source] }, CORPORA.articles).segments) add(`article:${article.slug}:field:${segment.path}`, href, article.title, `Field: ${segment.path}`, stripMarkup(segment.source), "content", segment.hash);
  }
  return index;
}

function sortedKeys(index: GlossaryUsageIndex): string[] {
  index.keys ??= [...index.postings.keys()].sort();
  return index.keys;
}

function postingsFrom(index: GlossaryUsageIndex, prefix: string): number[] {
  const keys = sortedKeys(index);
  let low = 0;
  let high = keys.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (keys[middle] < prefix) low = middle + 1;
    else high = middle;
  }
  const found: number[] = [];
  for (let at = low; at < keys.length && keys[at].startsWith(prefix); at += 1) found.push(...index.postings.get(keys[at])!);
  return found;
}

export type GlossaryUsageTerm = { term: string; kind?: string | null };

function matchingNodes(index: GlossaryUsageIndex, term: string, kind?: string | null): IndexedNode[] {
  const key = normalize(term);
  const matches = new Set(index.labels.get(key) ?? []);
  const stems = [...new Set(termFragments(term).flatMap((fragment) => words(fragment)))];
  const candidates = stems.map((stem) => postingsFrom(index, stem)).sort((a, b) => a.length - b.length)[0] ?? [];
  for (const position of candidates) {
    const node = index.nodes[position];
    if (node.prose !== undefined && mentionsTerm(node.prose, term, { kind: kind ?? undefined })) matches.add(position);
  }
  return [...matches].map((position) => index.nodes[position]).sort((a, b) => a.kind.localeCompare(b.kind) * -1 || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

export function queryGlossaryUsage(index: GlossaryUsageIndex, term: string, offset = 0, kind?: string | null): GlossaryUsageResponse {
  const nodes = matchingNodes(index, term, kind);
  return {
    term,
    nodes: nodes.slice(offset, offset + PAGE_SIZE).map(({ text: _text, segment: _segment, prose: _prose, ...node }) => node),
    totalSourceNodes: nodes.length,
    nextOffset: offset + PAGE_SIZE < nodes.length ? offset + PAGE_SIZE : null,
    coverage: GLOSSARY_USAGE_COVERAGE,
  };
}

type UsageIndexSnapshot = {
  target: string;
  reads: PublicDataReadAdapter;
  expiresAt: number;
  promise: Promise<GlossaryUsageIndex>;
  value?: GlossaryUsageIndex;
  builtAt: number;
  refreshing?: Promise<void>;
};

const MAX_STALE_MS = 30 * 60 * 1000;

let snapshot: UsageIndexSnapshot | undefined;

async function buildUsageIndex(reads: PublicDataReadAdapter, sources?: GlossaryUsageReads) {
  if (sources) return buildGlossaryUsageIndex(sources);
  if (reads.getPublicGlossaryUsageCorpus) {
    const corpus = await reads.getPublicGlossaryUsageCorpus();
    return buildGlossaryUsageIndex({
      getPublicSubstanceDocuments: async () => corpus.substances,
      getPublicEffectArticles: async () => corpus.effects,
      getPublishedEffectIndexArticles: async () => corpus.articles,
    });
  }
  return buildGlossaryUsageIndex({
    getPublicSubstanceDocuments: () => reads.getPublicSubstanceDocuments(),
    getPublicEffectArticles,
    getPublishedEffectIndexArticles,
  });
}

function refreshUsageIndex(current: UsageIndexSnapshot, sources?: GlossaryUsageReads) {
  current.refreshing = buildUsageIndex(current.reads, sources).then(
    (value) => {
      current.value = value;
      current.builtAt = Date.now();
      current.promise = Promise.resolve(value);
      current.expiresAt = Date.now() + CACHE_TTL_MS;
    },
    (error) => {
      current.expiresAt = Date.now() + REFRESH_RETRY_MS;
      console.error("[glossary-usage] Usage index refresh failed; serving the previous index", error);
    },
  ).finally(() => {
    current.refreshing = undefined;
  });
}

async function getGlossaryUsageIndex(sources?: GlossaryUsageReads, awaitRefreshAfterMs = MAX_STALE_MS): Promise<GlossaryUsageIndex> {
  const reads = getPublicDataReadAdapter();
  const target = resolveRuntimePostgresTarget().url;
  if (!snapshot || snapshot.target !== target || snapshot.reads !== reads) {
    const next: UsageIndexSnapshot = { target, reads, expiresAt: Infinity, builtAt: 0, promise: buildUsageIndex(reads, sources) };
    snapshot = next;
    next.promise.then(
      (value) => { next.value = value; next.builtAt = Date.now(); next.expiresAt = Date.now() + CACHE_TTL_MS; },
      () => { if (snapshot === next) snapshot = undefined; },
    );
    return next.promise;
  }
  if (snapshot.value && snapshot.expiresAt <= Date.now() && !snapshot.refreshing) {
    refreshUsageIndex(snapshot, sources);
  }
  if (snapshot.value && Date.now() - snapshot.builtAt > awaitRefreshAfterMs) {
    const current = snapshot;
    await current.refreshing;
    if (Date.now() - current.builtAt > awaitRefreshAfterMs) throw new Error("The glossary usage index could not be refreshed.");
    return current.value!;
  }
  return snapshot.value ?? snapshot.promise;
}

const GLOSSARY_USAGE_TAGS = [
  PUBLIC_DATA_CACHE_TAGS.all,
  PUBLIC_SUBSTANCE_CONTENT_TAG,
  PUBLIC_DATA_CACHE_TAGS.effects,
  PUBLIC_DATA_CACHE_TAGS.articles,
  PUBLIC_DATA_CACHE_TAGS.replications,
  PUBLIC_DATA_CACHE_TAGS.layouts,
];

async function queryTermGlossaryUsage(term: string, offset: number, kind: string | null): Promise<GlossaryUsageResponse> {
  const reads = getPublicDataReadAdapter();
  const target = resolveRuntimePostgresTarget().url;
  if (
    snapshot?.value &&
    snapshot.target === target &&
    snapshot.reads === reads &&
    snapshot.expiresAt > Date.now()
  ) {
    return queryGlossaryUsage(snapshot.value, term, offset, kind);
  }
  if (reads.getPublicGlossaryUsageCorpus) {
    const key = normalize(term);
    const stems = extractAsciiQueryStems(term);
    const corpus = await reads.getPublicGlossaryUsageCorpus({
      substanceStems: STATIC_SUBSTANCE_LABELS.has(key) ? undefined : stems,
      effectStems: STATIC_EFFECT_LABELS.has(key) ? undefined : stems,
      articleStems: stems,
    });
    const index = await buildGlossaryUsageIndex({
      getPublicSubstanceDocuments: async () => corpus.substances,
      getPublicEffectArticles: async () => corpus.effects,
      getPublishedEffectIndexArticles: async () => corpus.articles,
    });
    return queryGlossaryUsage(index, term, offset, kind);
  }
  return queryGlossaryUsage(await getGlossaryUsageIndex(), term, offset, kind);
}

// Each answered page is kept in the shared cache, not only in this instance.
const readGlossaryUsagePage = publicDataCache(
  queryTermGlossaryUsage,
  ["glossary-usage-page-v1"],
  { revalidate: 300, tags: GLOSSARY_USAGE_TAGS },
);

export async function getGlossaryUsage(term: string, offset = 0, kind?: string | null): Promise<GlossaryUsageResponse> {
  return readGlossaryUsagePage(term, offset, kind ?? null);
}

export type GlossaryExampleCandidate = { hash: string; english: string; href: string };

export function queryGlossaryExampleCandidates(index: GlossaryUsageIndex, term: string, kind?: string | null): GlossaryExampleCandidate[] {
  return matchingNodes(index, term, kind).slice(0, PAGE_SIZE).flatMap((node) =>
    node.segment ? [{ hash: node.segment.hash, english: node.segment.english, href: node.href }] : []);
}

const uniqueTerms = (terms: readonly GlossaryUsageTerm[]): GlossaryUsageTerm[] =>
  [...new Map(terms.map((entry) => [entry.term, { term: entry.term, kind: entry.kind ?? null }])).values()];

export async function getGlossaryExampleCandidates(terms: readonly GlossaryUsageTerm[], sources: GlossaryUsageReads): Promise<Record<string, GlossaryExampleCandidate[]>> {
  if (terms.length === 0) return {};
  const index = await getGlossaryUsageIndex(sources, CACHE_TTL_MS);
  return Object.fromEntries(uniqueTerms(terms).map((entry) => [entry.term, queryGlossaryExampleCandidates(index, entry.term, entry.kind)]));
}

async function buildGlossaryUsages(terms: readonly GlossaryUsageTerm[]): Promise<GlossaryUsageMap> {
  if (terms.length === 0) return {};
  const index = await getGlossaryUsageIndex();
  return Object.fromEntries(terms.map((entry) => [entry.term, queryGlossaryUsage(index, entry.term, 0, entry.kind)]));
}

const GLOSSARY_USAGE_CHUNK_TERMS = 100;

const readGlossaryUsageChunk = publicDataCache(
  buildGlossaryUsages,
  ["glossary-usage-disclosures-v2"],
  { revalidate: 300, tags: GLOSSARY_USAGE_TAGS },
);

export async function getGlossaryUsages(terms: readonly GlossaryUsageTerm[]): Promise<GlossaryUsageMap> {
  const unique = uniqueTerms(terms);
  const chunks: GlossaryUsageTerm[][] = [];
  for (let offset = 0; offset < unique.length; offset += GLOSSARY_USAGE_CHUNK_TERMS) {
    chunks.push(unique.slice(offset, offset + GLOSSARY_USAGE_CHUNK_TERMS));
  }
  return Object.assign({}, ...await Promise.all(chunks.map((chunk) => readGlossaryUsageChunk(chunk))));
}
