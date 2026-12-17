import "server-only";

import { createHash } from "node:crypto";
import { getPublicSubstanceBySlug } from "@server/data/publicData.substances";
import { getPublicApiLocalizedSubstance } from "@server/public-api/translations";
import type { PublicSubstanceRecord } from "@server/data/publicData.shared";
import { isLocaleCode } from "@/i18n/localeRegistry.mjs";
import type { UiLocale } from "@/i18n/messages";
import { buildFieldPath } from "@/data/schema/fieldPath";
import { doseRangeTransformer, durationStageTransformer } from "@/data/schema/transformers";
import { buildCitationNumbering } from "@/lib/citations/referenceModel";
import { CITATION_MARKER_PATTERN } from "@/lib/citations/citationTokens";
import { EDITABLE_ARTICLE_FIELD_KINDS, isEditableRangeValue } from "../../../../server/lib/articleFieldWrites";
import { ARTICLE_EDITOR_SECTIONS, articleSectionForPath } from "../articleSections";
import type { SuggestionField, SuggestionSource } from "./suggestion";

// These sections use full forms in the staff editor. Readers can suggest changes
// to their public wording but can never submit an object or an article patch.
const extraText = [
  "identification.iupac_name", "identification.cas_number", "identification.molecular_formula",
  "identification.molecular_weight", "identification.smiles", "identification.inchi_key",
  "classification.psychoactive_class[]", "classification.chemical_class[]",
  "interactions.dangerous[]", "interactions.unsafe[]", "interactions.caution[]",
  "subjective_effects.notes.sensory", "subjective_effects.sensory.*.subcategories.*.effects[].description",
  "subjective_effects.physical.*.effects[].description", "subjective_effects.cognitive.*.effects[].description",
  "subjective_effects.progressive_stages.*.effects[].description",
  "pharmacology.summary", "pharmacology.protein_binding", "pharmacology.volume_of_distribution",
  "pharmacology.metabolites[]", "pharmacology.binding_sites[].affinity", "pharmacology.binding_sites[].efficacy",
  "pharmacology.half_life", "reagent_testing.*", "references[].title", "references[].url",
  "legality.countries.*.status", "legality.usStates.*.status", "legality.usStates.*.cities.*.status",
  "comparisons[].comparison", "history_culture.sections[].heading", "history_culture.sections[].subsections[].heading",
];

const words = (key: string) => key.replace(/_/g, " ").replace(/^./, (letter) => letter.toUpperCase());

export function projectSuggestionSource(article: PublicSubstanceRecord, slug: string, locale: UiLocale): SuggestionSource {
  const fields: SuggestionField[] = [];
  const { numbersById } = buildCitationNumbering(article.references ?? [], article);
  function visit(value: unknown, pattern: string[], keys: (string | number)[], labels: string[]) {
    const [part, ...rest] = pattern;
    if (!part) {
      const path = buildFieldPath(...keys);
      const section = articleSectionForPath(path);
      if (!section) return;
      let text = "";
      if (typeof value === "string") {
        text = value.replace(CITATION_MARKER_PATTERN, (_token, id) => {
          if (!id) return "[?]";
          return numbersById.has(id) ? `[${numbersById.get(id)}]` : "[?]";
        });
      } else if (Array.isArray(value) && value.every((name) => typeof name === "string")) {
        text = value.join(", ");
      } else if (isEditableRangeValue(value)) {
        if (value.min !== null || value.max !== null) {
          text = keys[0] === "duration"
            ? durationStageTransformer.toForm(value)
            : doseRangeTransformer.toForm(value);
        }
      } else if (value != null) return;
      const label = labels.slice(1).join(" › ") || labels[0];
      const referenceId = keys[0] === "references" && typeof keys[1] === "number" ? article.references?.[keys[1]]?.id : null;
      fields.push({ path, label, text, section,
        ...(isEditableRangeValue(value) ? { range: value } : {}),
        ...(referenceId ? { referenceId } : {}),
      });
      return;
    }
    if (!value || typeof value !== "object") return;
    const row = value as Record<string, unknown>;
    if (part === "*") {
      for (const [key, child] of Object.entries(row)) {
        visit(child, rest, [...keys, key], [...labels, words(key)]);
      }
    } else if (part.endsWith("[]")) {
      const key = part.slice(0, -2);
      const list = row[key];
      if (Array.isArray(list)) list.forEach((item, index) => {
        const title = item?.route || item?.heading || item?.system || item?.drug || item?.name || item?.target;
        const name = title ? words(String(title)) : `${words(key)} ${index + 1}`;
        visit(item, rest, [...keys, key, index], [...labels, ...(keys.length ? [] : [key]), name]);
      });
    } else {
      visit(row[part], rest, [...keys, part], [...labels, words(part)]);
    }
  }
  for (const template of [...Object.keys(EDITABLE_ARTICLE_FIELD_KINDS), ...extraText]) {
    visit(article, template.split("."), [], []);
  }
  // Let readers propose an addition even on a stub with no rows to edit.
  for (const section of ARTICLE_EDITOR_SECTIONS) {
    if (section === "summary") continue;
    fields.push({ section, path: `${section}.addition`, label: "New information", text: "" });
  }
  const version = "publicRevision" in article ? article.publicRevision : null;
  const revision = createHash("sha256").update(JSON.stringify([slug, locale, version, fields])).digest("hex");
  return { slug, locale, title: article.title.trim() || slug, revision, fields };
}

export async function loadSuggestionSource(slug: unknown, locale: unknown): Promise<SuggestionSource | null> {
  if (typeof slug !== "string" || slug.length > 200 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !isLocaleCode(locale)) return null;
  const article = locale === "en"
    ? await getPublicSubstanceBySlug(slug)
    : (await getPublicApiLocalizedSubstance(slug, locale))?.record;
  return article ? projectSuggestionSource(article, slug, locale) : null;
}
