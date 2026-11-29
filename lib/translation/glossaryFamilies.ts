import { CATEGORY_SLUG_TO_TAG_GROUPS, EFFECT_CATEGORY_DEFINITIONS } from "../../src/data/effectCategoryDefinitions";
import { FLAT_CATEGORIES, PARENT_CATEGORIES } from "../../src/features/effects/pages/effectsIndexConfig";
import { kindLabel } from "../../src/lib/glossary/glossaryCategories";
import type { PublicDataReadAdapter } from "../data/publicData.reads";

export type GlossaryFamily = { category: string; subcategory: string | null };

export type GlossaryFamilyEffect = { name: string; tags: readonly string[] };

export type GlossaryFamilyTerm = { term: string; kind: string };

type IndexNode = GlossaryFamily & { tags: readonly string[] };

const INDEX_NODES: readonly IndexNode[] = PARENT_CATEGORIES.flatMap((parent) =>
  parent.subcategories.map((subcategory) => ({
    category: parent.displayTitle ?? parent.title,
    subcategory: subcategory.title ?? null,
    tags: subcategory.tags.map((tag) => tag.toLowerCase()),
  })),
);

function sameTagSet(left: readonly string[], right: readonly string[]): boolean {
  const a = new Set(left.map((tag) => tag.toLowerCase()));
  const b = new Set(right.map((tag) => tag.toLowerCase()));
  return a.size === b.size && [...a].every((tag) => b.has(tag));
}

function parentOfTags(tags: readonly string[]): string | null {
  const parents = new Set(INDEX_NODES.filter((node) => sameTagSet(node.tags, tags)).map((node) => node.category));
  return parents.size === 1 ? [...parents][0] : null;
}

function structuralParents(): ReadonlyMap<string, ReadonlySet<string>> {
  const parents = new Map<string, Set<string>>();
  const add = (label: string | undefined, parent: string | null) => {
    if (!label || !parent) return;
    const key = label.trim().toLowerCase();
    const known = parents.get(key);
    if (known) known.add(parent);
    else parents.set(key, new Set([parent]));
  };
  for (const parent of PARENT_CATEGORIES) {
    const label = parent.displayTitle ?? parent.title;
    add(parent.displayTitle, label);
    add(parent.title, label);
    for (const subcategory of parent.subcategories) add(subcategory.title, label);
  }
  for (const flat of FLAT_CATEGORIES) add(flat.title, parentOfTags(flat.tags));
  return parents;
}

const SUBCATEGORY_PARENTS = structuralParents();

function indexFamilyOfCategory(slug: string): GlossaryFamily | null {
  const parent = PARENT_CATEGORIES.find((candidate) => candidate.routeSlug === slug);
  if (parent) return { category: parent.displayTitle ?? parent.title, subcategory: null };
  const groups = CATEGORY_SLUG_TO_TAG_GROUPS[slug] ?? [];
  const nodes = groups.length === 1 ? INDEX_NODES.filter((node) => sameTagSet(node.tags, groups[0])) : [];
  return nodes.length === 1 ? { category: nodes[0].category, subcategory: nodes[0].subcategory } : null;
}

const CATEGORY_FAMILIES: ReadonlyMap<string, GlossaryFamily> = new Map(
  EFFECT_CATEGORY_DEFINITIONS.flatMap((definition) => {
    const family = indexFamilyOfCategory(definition.slug);
    return family ? [[definition.name.trim().toLowerCase(), family] as const] : [];
  }),
);

const SCALE_KINDS = new Set(["frequency", "route"]);

export function effectFamilies(effects: readonly GlossaryFamilyEffect[]): Record<string, GlossaryFamily> {
  const families: Record<string, GlossaryFamily> = {};
  for (const effect of effects) {
    const name = effect.name.trim();
    if (name.length === 0 || families[name]) continue;
    const tags = new Set(effect.tags.map((tag) => tag.toLowerCase()));
    const node = INDEX_NODES.find((candidate) => candidate.tags.every((tag) => tags.has(tag)));
    if (node) families[name] = { category: node.category, subcategory: node.subcategory };
  }
  return families;
}

export function glossaryFamilies(
  terms: readonly GlossaryFamilyTerm[],
  effects: readonly GlossaryFamilyEffect[],
): Record<string, GlossaryFamily> {
  const byEffect = new Map(Object.entries(effectFamilies(effects)).map(([name, family]) => [name.toLowerCase(), family]));
  const families: Record<string, GlossaryFamily> = {};
  for (const { term, kind } of terms) {
    const key = term.trim().toLowerCase();
    let family: GlossaryFamily | undefined;
    if (kind === "effect-name") family = byEffect.get(key);
    else if (kind === "effect-subcategory") {
      const parents = SUBCATEGORY_PARENTS.get(key);
      if (parents?.size === 1) family = { category: [...parents][0], subcategory: null };
    } else if (kind === "effect-category") family = CATEGORY_FAMILIES.get(key) ?? { category: term.trim(), subcategory: null };
    else if (kind.startsWith("enum:") || SCALE_KINDS.has(kind)) family = { category: kindLabel(kind), subcategory: null };
    if (family) families[term] = family;
  }
  return families;
}

export async function loadGlossaryFamilies(
  reads: Pick<PublicDataReadAdapter, "getPublicEffectIndex">,
  terms: readonly GlossaryFamilyTerm[],
): Promise<Record<string, GlossaryFamily>> {
  if (!terms.some((entry) => entry.kind === "effect-name")) return glossaryFamilies(terms, []);
  const effects = await reads.getPublicEffectIndex();
  if (!Array.isArray(effects) || effects.length === 0) {
    throw new Error("The effect index read returned no effects, so effect families cannot be known.");
  }
  return glossaryFamilies(terms, effects);
}
