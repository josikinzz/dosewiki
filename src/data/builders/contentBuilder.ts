import type { IconName } from "@/components/common/Icon";
import { resolveEffectNameAlias, type EffectLocation } from "@/data/effectNameAliases";
import { stripCitationTokens } from "@/lib/citations/citationTokens";
import { isReservedRootSegment } from "@/utils/publicRouteSegments";
import { slugify } from "@/utils/slug";

import type {
  SubstanceContent,
  HeroBadge,
  InfoSection,
  InfoSectionItemChip,
  NameVariant,
} from "../../types/content";
import type {
  Identification,
  SubjectiveEffects,
  SubstanceArticlePublicProjection,
  SubstanceArticleProjectionInput,
} from "../../schema";
import { getCategoryIcon, getChemicalClassIcon } from "../config/categoryIcons";
import {
  isDirectUrlOnlySubstance,
  isHiddenSubstance,
  normalizeMechanisms,
  projectSubstanceArticle,
  type NormalizedMechanism,
  type SubstancePriority,
} from "../../schema";
import {
  cleanString,
  normalizeKey,
  slugifyDrugName,
  titleize,
} from "./contentBuilderShared";
import { buildRoutes } from "./contentBuilderRoutes";
import {
  buildInteractionGroups,
  buildToleranceEntries,
} from "./contentBuilderInteractions";
import { buildArticleChemistryPresentation } from "./articleChemistryPresentation";
import { normalizeCasNumber } from "./casSearch";
export { slugifyDrugName } from "./contentBuilderShared";

export interface SubstanceRecord {
  id: number | null;
  name: string;
  slug: string;
  aliases: string[];
  casNumbers?: readonly string[];
  categories: string[];
  indexCategories: string[];
  chemicalClasses: string[];
  psychoactiveClasses: string[];
  priority: SubstancePriority;
  isHidden: boolean;
  isDirectUrlOnly: boolean;
  mechanisms: SubstanceMechanism[];
  content: SubstanceContent;
}

type SubstanceMechanism = NormalizedMechanism

function buildMechanisms(mechanismTags: string[]): SubstanceMechanism[] {
  return normalizeMechanisms(mechanismTags);
}

function buildInfoSections(
  projection: SubstanceArticlePublicProjection,
  mechanisms: SubstanceMechanism[],
): InfoSection[] {
  const items: InfoSection["items"] = [];
  const { identity, taxonomy, pharmacology } = projection;

  const substitutiveName = cleanString(identity.substitutiveName);
  if (substitutiveName) {
    items.push({ label: "Substitutive name", value: substitutiveName, icon: "lucide:atom" as IconName });
  }

  const iupacName = cleanString(identity.iupacName);
  if (iupacName) {
    items.push({ label: "IUPAC name", value: iupacName, icon: "lucide:flask-round" as IconName });
  }

  const chemicalClass = taxonomy.chemicalClasses.join("; ");
  if (chemicalClass) {
    const icon = taxonomy.chemicalClasses.length === 1 ? getChemicalClassIcon(chemicalClass) : undefined;
    items.push({
      label: "Chemical class",
      value: chemicalClass,
      icon: icon ?? "lucide:hexagon",
    });
  }

  if (mechanisms.length > 0) {
    const mechanism = mechanisms.map((entry) => entry.label).join("; ");
    const chips: InfoSectionItemChip[] = mechanisms.map((entry) => ({
      label: entry.label,
      base: entry.base,
      slug: entry.slug,
      qualifier: entry.qualifier,
      qualifierSlug: entry.qualifierSlug,
    }));

    items.push({
      label: "Mechanism of Action",
      value: mechanism,
      icon: "section:pharmacology" as IconName,
      chips,
    });
  }

  const psychoClass = taxonomy.psychoactiveClasses.join("; ");
  if (psychoClass) {
    items.push({ label: "Psychoactive class", value: psychoClass, icon: "lucide:brain-circuit" as IconName });
  }

  const halfLife = cleanString(pharmacology.halfLife);
  if (halfLife) {
    items.push({ label: "Half-life", value: halfLife, icon: "lucide:trending-down" as IconName });
  }

  if (items.length === 0) {
    return [];
  }

  return [
    {
      title: "Chemistry & Pharmacology",
      icon: "lucide:brain-cog" as IconName,
      items,
    },
  ];
}

function buildHeroBadges(categories: string[], normalizedKeys: string[]): HeroBadge[] {
  const badges: HeroBadge[] = [];
  const seen = new Set<string>();

  categories.forEach((category, index) => {
    const normalized = normalizedKeys[index];
    if (!normalized || seen.has(normalized)) {
      return;
    }
    seen.add(normalized);

    const icon = getCategoryIcon(normalized);
    badges.push({
      icon,
      label: titleize(category),
      categoryKey: normalized,
    });
  });

  return badges;
}

function buildPlaceholder(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    return "";
  }

  return trimmed
    .split(/\s+/)
    .map((segment) => segment.charAt(0).toUpperCase())
    .slice(0, 3)
    .join(" ");
}

function buildNameVariants(identification: Identification | undefined, baseName: string): NameVariant[] {
  const variants: NameVariant[] = [];
  const seen = new Set<string>();

  const baseKey = baseName.trim().toLocaleLowerCase("en-US");
  if (baseKey) {
    seen.add(baseKey);
  }

  const addVariant = (
    kind: NameVariant["kind"],
    label: string,
    values: string[] | string | null | undefined,
  ) => {
    const valueArray = Array.isArray(values) ? values : (cleanString(values) ? [values as string] : []);
    const cleanedValues: string[] = [];

    valueArray.forEach((entry) => {
      const normalizedEntry = cleanString(entry);
      if (!normalizedEntry) {
        return;
      }

      if (normalizedEntry.localeCompare(baseName, undefined, { sensitivity: "accent" }) === 0) {
        return;
      }

      const key = normalizedEntry.toLocaleLowerCase("en-US");
      if (seen.has(key)) {
        return;
      }

      seen.add(key);
      cleanedValues.push(normalizedEntry);
    });

    if (cleanedValues.length > 0) {
      variants.push({
        kind,
        label,
        values: cleanedValues,
      });
    }
  };

  addVariant("substitutive", "Substitutive name", identification?.substitutive_name);
  addVariant("iupac", "IUPAC name", identification?.iupac_name);
  addVariant("alternative", "Alternative names", identification?.alternative_names);

  return variants;
}

function resolveEffectRefSlug(name: string, location: EffectLocation): string | null {
  const nameSlug = slugify(name);
  const alias = resolveEffectNameAlias(nameSlug, location);

  if (alias === undefined) {
    return nameSlug;
  }

  return alias === null || alias.startsWith("/effects/category/")
    ? null
    : alias.slice("/effects/".length);
}

function extractEffectNames(category: Record<string, { note: string; effects: { name: string; description: string }[] }> | undefined): string[] {
  if (!category || typeof category !== "object") {
    return [];
  }

  const names: string[] = [];
  for (const subcategory of Object.values(category)) {
    if (!subcategory || typeof subcategory !== "object") {
      continue;
    }
    const effects = subcategory.effects;
    if (!Array.isArray(effects)) {
      continue;
    }
    for (const entry of effects) {
      const name = cleanString(entry?.name);
      if (name) {
        names.push(name);
      }
    }
  }
  return names;
}

function flattenSubjectiveEffects(effects: SubjectiveEffects | undefined): {
  names: string[];
  slugs: (string | null)[];
} {
  if (!effects) {
    return { names: [], slugs: [] };
  }

  const names: string[] = [];
  const slugs: (string | null)[] = [];

  const collect = (
    category: Parameters<typeof extractEffectNames>[0],
    location: EffectLocation,
  ) => {
    for (const name of extractEffectNames(category)) {
      names.push(name);
      slugs.push(resolveEffectRefSlug(name, location));
    }
  };

  if (effects.sensory) {
    const sensory = effects.sensory;
    collect(sensory.visual?.subcategories, "sensory.visual");
    collect(sensory.auditory?.subcategories, "sensory.auditory");
    collect(sensory.tactile?.subcategories, "sensory.tactile");
    collect(sensory.olfactory?.subcategories, "sensory.olfactory");
    collect(sensory.gustatory?.subcategories, "sensory.gustatory");
    collect(sensory.multisensory?.subcategories, "sensory.multisensory");
  }

  collect(effects.cognitive, "cognitive");
  collect(effects.physical, "physical");

  return { names, slugs };
}

export function buildSubstanceRecord(article: SubstanceArticleProjectionInput): SubstanceRecord | null {
  const projection = projectSubstanceArticle(article);
  const identification = article.identification;
  const harmPotential = projection.harmPotential;

  const { identity, taxonomy } = projection;
  const baseName = identity.displayName;
  if (!baseName) {
    return null;
  }

  const id = identity.id;
  // Published articles keep their URL when the name changes. Raw imports can lack a slug.
  const storedSlug = "slug" in article && typeof article.slug === "string" ? article.slug.trim() : "";
  const slug = storedSlug && slugify(storedSlug) === storedSlug && !isReservedRootSegment(storedSlug)
    ? storedSlug
    : slugifyDrugName(baseName, id !== null ? `article-${id}` : baseName);

  const psychoactiveClasses = taxonomy.psychoactiveClasses;
  const chemicalClasses = taxonomy.chemicalClasses;
  const categories = [...psychoactiveClasses, ...chemicalClasses];
  const normalizedCategories = categories.map((category) => normalizeKey(category));

  const indexCategories = taxonomy.indexCategories;
  const normalizedIndexCategories = indexCategories.map((value) => normalizeKey(value)).filter((value) => value.length > 0);
  const isHidden = isHiddenSubstance(normalizedIndexCategories);

  const priority = article.priority ?? "normal";
  const isDirectUrlOnly = isDirectUrlOnlySubstance(priority);

  const nameVariants = buildNameVariants(identification, baseName);
  const aliases = nameVariants.flatMap((variant) => variant.values);
  const casNumber = normalizeCasNumber(identification?.cas_number);
  const referenceName = identity.substitutiveName || identity.iupacName || null;
  const displayAliases = referenceName
    ? aliases.filter(
        (alias) =>
          alias.localeCompare(referenceName, undefined, { sensitivity: "accent" }) !== 0,
      )
    : aliases;

  const { routes, routeOrder, note } = buildRoutes(
    projection.routes.dosage,
    projection.routes.duration,
  );
  const mechanisms = buildMechanisms(projection.pharmacology.mechanismTags);

  const addictionSummary = typeof (harmPotential as { addiction_liability?: unknown } | null | undefined)?.addiction_liability === "string"
    ? cleanString((harmPotential as { addiction_liability?: string }).addiction_liability) ?? ""
    : "";

  const { names: subjectiveEffects, slugs: subjectiveEffectSlugs } =
    flattenSubjectiveEffects(article.subjective_effects);

  const content: SubstanceContent = {
    name: baseName,
    subtitle: cleanString(stripCitationTokens(article.summary ?? "")) ?? "",
    aliases: displayAliases,
    nameVariants,
    moleculePlaceholder: buildPlaceholder(baseName),
    heroBadges: buildHeroBadges(categories, normalizedCategories),
    categoryKeys: normalizedCategories,
    dosageUnitsNote: note,
    routes,
    routeOrder,
    addictionSummary,
    subjectiveEffects,
    subjectiveEffectSlugs,
    interactions: buildInteractionGroups(projection.interactions),
    tolerance: buildToleranceEntries(article.tolerance),
    reagentTesting: article.reagent_testing ?? {},
    chemistryPresentation: buildArticleChemistryPresentation(article),
    notes: cleanString(article.summary) ?? "",
    sourceCitations: projection.citations.source,
    citations: projection.citations.supporting,
    infoSections: buildInfoSections(projection, mechanisms),
    categories,
  };

  return {
    id,
    name: baseName,
    aliases,
    ...(casNumber ? { casNumbers: [casNumber] } : {}),
    slug,
    categories,
    indexCategories,
    chemicalClasses,
    psychoactiveClasses,
    priority,
    isHidden,
    isDirectUrlOnly,
    mechanisms,
    content,
  };
}
