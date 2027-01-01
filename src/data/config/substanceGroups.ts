import { msg, type UiLocale } from "@/i18n/messages";
import { localizedSubstanceName } from "@/i18n/substanceNames";
import { nameCollator } from "@server/next/nameCollator";

/**
 * How each group of substances is titled on a page. The stored label stays the
 * key for icons, links and anchors. A label missing here is shown as stored.
 */
const GROUP_NAMES: Readonly<Record<string, string>> = {
  // Classes
  Psychedelic: msg("Psychedelics"),
  Dissociative: msg("Dissociatives"),
  Deliriant: msg("Deliriants"),
  "A-typical Hallucinogen": msg("Atypical hallucinogens"),
  "Atypical Hallucinogen": msg("Atypical hallucinogens"),
  Entactogen: msg("Entactogens"),
  Stimulant: msg("Stimulants"),
  Nootropic: msg("Nootropics"),
  Cannabinoid: msg("Cannabinoids"),
  Opioid: msg("Opioids"),
  Antidepressant: msg("Antidepressants"),
  Antipsychotic: msg("Antipsychotics"),
  Oneirogen: msg("Oneirogens"),
  // Chemical class pages file sedatives under the article label "Depressant".
  Depressant: msg("Sedative-hypnotics"),
  // Sections
  Tryptamine: msg("Tryptamines"),
  Lysergamide: msg("Lysergamides"),
  Arylcyclohexylamine: msg("Arylcyclohexylamines"),
  "Diarylethylamine (substituted)": msg("Substituted diarylethylamines"),
  Amphetamine: msg("Amphetamines"),
  Benzofuran: msg("Benzofurans"),
  Cathinone: msg("Cathinones"),
  "Modafinil-like": msg("Modafinil analogues"),
  Morphinan: msg("Morphinans"),
  "Racetam and peptide-like": msg("Racetams and related peptides"),
  "Alkaloid (tropane)": msg("Tropane alkaloids"),
  "Other GABAergics": msg("Other sedative-hypnotics"),
  Natural: msg("Natural cannabinoids"),
  Synthetic: msg("Synthetic cannabinoids"),
};

export function substanceGroupName(storedLabel: string): string {
  return GROUP_NAMES[storedLabel] ?? storedLabel;
}

/** A to Z by the name the reader sees. */
export function sortSubstances<T extends { slug: string; name: string }>(
  substances: readonly T[],
  locale: UiLocale,
): T[] {
  const byName = nameCollator(locale);
  return substances
    .map((substance) => ({ substance, name: localizedSubstanceName(locale, substance.slug, substance.name) }))
    .sort((a, b) => byName.compare(a.name, b.name))
    .map(({ substance }) => substance);
}
