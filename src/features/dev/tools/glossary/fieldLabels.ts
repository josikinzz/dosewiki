import type { TranslationRecordKind } from "@server/translation/liveTranslation";
import { EFFECT_ARTICLE_SECTION_TITLES } from "@/features/effects/articleSectionModel";
import { getSubstanceSectionManifestEntries } from "@/schema/substance/sectionCatalog";

const SEPARATOR = " › ";

let substanceSections: Map<string, string> | null = null;

function substanceSectionOf(field: string): string | undefined {
  if (!substanceSections) {
    substanceSections = new Map();
    for (const section of getSubstanceSectionManifestEntries()) {
      if (!section.public.visible) continue;
      for (const articleField of section.articleFields) if (!substanceSections.has(articleField)) substanceSections.set(articleField, section.label);
    }
  }
  return substanceSections.get(field);
}

const EFFECT_SECTIONS: Readonly<Record<string, string>> = {
  name: "Name",
  summary: EFFECT_ARTICLE_SECTION_TITLES.overview,
  description_raw: EFFECT_ARTICLE_SECTION_TITLES.overview,
  analysis_raw: EFFECT_ARTICLE_SECTION_TITLES.analysis,
  style_variations_raw: EFFECT_ARTICLE_SECTION_TITLES.styleVariations,
  personal_commentary_raw: EFFECT_ARTICLE_SECTION_TITLES.personalCommentary,
};

function words(key: string): string {
  return key
    .replace(/_raw$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[._-]+/g, " ")
    .trim()
    .toLowerCase();
}

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function singular(text: string): string {
  if (text.endsWith("ies")) return `${text.slice(0, -3)}y`;
  return /[^su]s$/.test(text) ? text.slice(0, -1) : text;
}

function sectionOf(kind: TranslationRecordKind, field: string): string {
  if (kind === "article") return substanceSectionOf(field) ?? capitalized(words(field));
  if (kind === "effect") return EFFECT_SECTIONS[field] ?? capitalized(words(field));
  return capitalized(words(field));
}

export function readableFieldLabel(kind: TranslationRecordKind, path: string): string {
  const [pointer, span] = path.split("#");
  const parts = pointer.match(/[^.[\]]+|\[\d+\]/g) ?? [pointer];
  const [field, ...rest] = parts;
  const labels = [sectionOf(kind, field)];
  let previous = words(field);
  for (const part of rest) {
    const index = /^\[(\d+)\]$/.exec(part);
    if (index) {
      labels.push(`${singular(previous)} ${Number(index[1]) + 1}`);
      continue;
    }
    previous = words(part);
    labels.push(previous);
  }
  const merged = labels.filter((label, at) => {
    if (at === 0) return true;
    const next = labels[at + 1];
    return !(next && /\s\d+$/.test(next) && next.startsWith(`${singular(label)} `));
  });
  if (span !== undefined && /^\d+$/.test(span)) merged.push(`part ${Number(span) + 1}`);
  return merged.join(SEPARATOR);
}
