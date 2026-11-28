import type { GlossaryFamily } from "@/lib/glossary/glossaryApiTypes";
import { FREQUENCY_TERMS, GLOSSARY_CATEGORIES, kindLabel } from "@/lib/glossary/glossaryCategories";
import { DOSE_TIERS, DURATION_STAGES } from "@/features/article/components/sections/dosageDurationLabels";
import { CARCINOGENICITY_LEVEL_CONFIG, EVIDENCE_LEVEL_CONFIG, RISK_LEVEL_CONFIG } from "@/features/article/components/sections/harm-potential/harmPotentialLabels";
import { INTERACTION_TIERS } from "@/features/article/components/sections/interactionTierLabels";
import { PARENT_CATEGORIES } from "@/features/effects/pages/effectsIndexConfig";
import { CANONICAL_LEGAL_STATUSES, CANONICAL_STATUS_LABELS } from "@/schema/substance/legalStatuses";

import type { GlossaryRow } from "./glossaryModel";

export type GlossaryFamilyGroup = { id: string; family: GlossaryFamily | null; rows: GlossaryRow[] };

const familyKey = (category: string, subcategory: string | null) => JSON.stringify([category.trim().toLowerCase(), subcategory?.trim().toLowerCase() ?? null]);

const FAMILY_ORDER: ReadonlyMap<string, number> = new Map(
  [
    ...PARENT_CATEGORIES.flatMap((parent) => {
      const label = parent.displayTitle ?? parent.title;
      return [familyKey(label, null), ...parent.subcategories.flatMap((subcategory) => (subcategory.title ? [familyKey(label, subcategory.title)] : []))];
    }),
    ...GLOSSARY_CATEGORIES.flatMap((category) => category.kinds).map((kind) => familyKey(kindLabel(kind), null)),
  ].map((key, index) => [key, index] as const),
);

const SCALE_ORDER: Readonly<Record<string, readonly string[]>> = {
  frequency: FREQUENCY_TERMS,
  "enum:dose-tier": DOSE_TIERS.map(({ label }) => label),
  "enum:duration-stage": DURATION_STAGES.map(({ label }) => label),
  "enum:risk-level": Object.values(RISK_LEVEL_CONFIG).map(({ label }) => label),
  "enum:carcinogenicity-level": Object.values(CARCINOGENICITY_LEVEL_CONFIG).map(({ label }) => label),
  "enum:evidence-level": Object.values(EVIDENCE_LEVEL_CONFIG).map(({ label }) => label),
  "enum:interaction-tier": INTERACTION_TIERS.map(({ label }) => label),
  "enum:legal-status": CANONICAL_LEGAL_STATUSES.map((value) => CANONICAL_STATUS_LABELS[value]),
};

const LEAD_RANK: Readonly<Record<string, number>> = { "effect-category": 0, "effect-subcategory": 1 };

function scaleRank(row: GlossaryRow): number {
  const scale = SCALE_ORDER[row.kind];
  if (!scale) return 0;
  const term = row.term.trim().toLowerCase();
  const index = scale.findIndex((label) => label.trim().toLowerCase() === term);
  return index < 0 ? scale.length : index;
}

function compareFamilies(a: GlossaryFamily, b: GlossaryFamily): number {
  const left = FAMILY_ORDER.get(familyKey(a.category, a.subcategory));
  const right = FAMILY_ORDER.get(familyKey(b.category, b.subcategory));
  if (left !== undefined && right !== undefined) return left - right;
  if (left !== undefined) return -1;
  if (right !== undefined) return 1;
  return a.category.localeCompare(b.category) || (a.subcategory ?? "").localeCompare(b.subcategory ?? "");
}

export function familyLabel(family: GlossaryFamily): string {
  return family.subcategory ? `${family.category}, ${family.subcategory}` : family.category;
}

export function groupByFamily(rows: readonly GlossaryRow[], families: Readonly<Record<string, GlossaryFamily>>): GlossaryFamilyGroup[] | null {
  const buckets = new Map<string, GlossaryFamilyGroup>();
  const rest: GlossaryRow[] = [];
  for (const row of rows) {
    const family = families[row.term];
    if (!family) {
      rest.push(row);
      continue;
    }
    const id = familyKey(family.category, family.subcategory);
    const bucket = buckets.get(id);
    if (bucket) bucket.rows.push(row);
    else buckets.set(id, { id, family, rows: [row] });
  }
  if (buckets.size === 0) return null;
  const order = (row: GlossaryRow) => [LEAD_RANK[row.kind] ?? 2, scaleRank(row)] as const;
  const groups = [...buckets.values()]
    .sort((a, b) => compareFamilies(a.family!, b.family!))
    .map((group) => ({
      ...group,
      rows: group.rows
        .map((row, index) => ({ row, index, rank: order(row) }))
        .sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.index - b.index)
        .map(({ row }) => row),
    }));
  return rest.length ? [...groups, { id: "other", family: null, rows: rest }] : groups;
}
