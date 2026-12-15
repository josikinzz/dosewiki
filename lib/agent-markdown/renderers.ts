// Pure Markdown renderers for public records. Section headings are English;
// record text is whatever the caller loaded (English or localized).

import type { SubstanceArticle } from "../../src/schema";
import type { Reference } from "../../src/schema/substance/shared";
import { buildCitationNumbering } from "../../src/lib/citations/referenceModel";
import { projectEffectCitations, type RawEffectCitation } from "../../src/lib/citationProjection";
import { CITE_TOKEN_PATTERN } from "../../src/lib/citations/citationTokens";
import type { CategoryDetail } from "../../src/data/builders/library";
import type { TripReport } from "../../src/types/tripReport";
import { resolveTripReportLicense } from "../../src/types/tripReport";
import {
  absoluteUrl,
  bulletList,
  inline,
  numberedCitations,
  paragraph,
  sections,
  table,
  type MarkdownSection,
} from "./document";
import { vcodeToMarkdown } from "./vcode";

export type RenderContext = { origin: string };

type DoseRange = { min: number | null; max: number | null; unit: string };

export function formatRange(range: DoseRange | null | undefined): string {
  if (!range) return "";
  const unit = range.unit ? ` ${range.unit}` : "";
  if (range.min !== null && range.max !== null) return range.min === range.max ? `${range.min}${unit}` : `${range.min}-${range.max}${unit}`;
  if (range.min !== null) return `${range.min}+${unit}`;
  if (range.max !== null) return `up to ${range.max}${unit}`;
  return "";
}

function humanize(key: string): string {
  const words = key.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// ---------------------------------------------------------------- substance

type SubstanceInput = Partial<SubstanceArticle> & { title: string; slug?: string };

export function renderSubstanceBody(article: SubstanceInput): string {
  const references = (article.references ?? []) as Reference[];
  const numbering = buildCitationNumbering(references, article);
  const cite = (text: unknown): string =>
    paragraph(text)
      .replace(CITE_TOKEN_PATTERN, (_token, id: string) => {
        const number = numbering.numbersById.get(id);
        return number ? `[${number}]` : "";
      })
      .replace(/\[citation-needed\]/g, "[citation needed]");
  const id = article.identification;
  const classification = article.classification;
  const parts: MarkdownSection[] = [];

  parts.push({ heading: "Summary", body: cite(article.summary) });

  if (id) {
    parts.push({
      heading: "Identification",
      body: bulletList([
        id.common_name && `Common name: ${inline(id.common_name)}`,
        id.substitutive_name && `Substitutive name: ${inline(id.substitutive_name)}`,
        id.alternative_names?.length ? `Alternative names: ${id.alternative_names.map(inline).join(", ")}` : null,
        id.iupac_name && `IUPAC name: ${inline(id.iupac_name)}`,
        id.botanical_name && `Botanical name: ${inline(id.botanical_name)}`,
        id.molecular_formula && `Molecular formula: ${inline(id.molecular_formula)}`,
        id.molecular_weight && `Molecular weight: ${inline(id.molecular_weight)}`,
        id.cas_number && `CAS number: ${inline(id.cas_number)}`,
        id.smiles && `SMILES: \`${id.smiles.replace(/`/g, "")}\``,
        id.inchi_key && `InChIKey: ${inline(id.inchi_key)}`,
      ]),
    });
  }

  if (classification) {
    parts.push({
      heading: "Classification",
      body: bulletList([
        classification.psychoactive_class?.length ? `Psychoactive class: ${classification.psychoactive_class.map(inline).join(", ")}` : null,
        classification.chemical_class?.length ? `Chemical class: ${classification.chemical_class.map(inline).join(", ")}` : null,
      ]),
    });
  }

  const dosageRoutes = article.dosage?.routes ?? [];
  if (dosageRoutes.length) {
    parts.push({
      heading: "Dosage",
      body: dosageRoutes
        .map((route) => {
          const ranges = route.dose_ranges;
          const rows = (["threshold", "light", "moderate", "strong", "heavy"] as const)
            .map((tier) => [humanize(tier), formatRange(ranges?.[tier])])
            .filter(([, value]) => value);
          return [
            `### ${inline(route.route) || "Route"}`,
            table(["Tier", "Dose"], rows),
            route.bioavailability ? `Bioavailability: ${cite(route.bioavailability)}` : "",
            cite(route.bioavailability_notes),
            cite(route.notes),
          ].filter(Boolean).join("\n\n");
        })
        .join("\n\n"),
    });
  }

  const durationRoutes = article.duration?.routes ?? [];
  if (durationRoutes.length) {
    parts.push({
      heading: "Duration",
      body: durationRoutes
        .map((route) => {
          const stages = route.stages;
          const rows = (["onset", "come_up", "peak", "offset", "after_effects", "total_duration"] as const)
            .map((stage) => [humanize(stage), formatRange(stages?.[stage])])
            .filter(([, value]) => value);
          return [
            `### ${inline(route.route) || "Route"}`,
            table(["Stage", "Duration"], rows),
            route.half_life ? `Half-life: ${cite(route.half_life)}` : "",
            cite(route.half_life_notes),
          ].filter(Boolean).join("\n\n");
        })
        .join("\n\n"),
    });
  }

  const effects = article.subjective_effects;
  if (effects) {
    const effectList = (category: Record<string, { note?: string; effects?: Array<{ name: string; description: string }> }> | null | undefined) =>
      Object.entries(category ?? {})
        .flatMap(([subcategory, value]) => {
          const items = (value?.effects ?? []).map((effect) =>
            `- **${inline(effect.name)}**${effect.description ? `: ${inline(cite(effect.description))}` : ""}`);
          return items.length ? [`#### ${humanize(subcategory)}\n\n${items.join("\n")}`] : [];
        })
        .join("\n\n");
    const sensory = Object.entries(effects.sensory ?? {})
      .map(([sense, value]) => {
        const body = effectList(value?.subcategories);
        return body ? `#### ${humanize(sense)}\n\n${body.replace(/^#### /gm, "##### ")}` : "";
      })
      .filter(Boolean)
      .join("\n\n");
    parts.push({
      heading: "Subjective effects",
      body: [
        cite(effects.notes?.overview),
        sensory && `### Sensory\n\n${cite(effects.notes?.sensory)}\n\n${sensory}`,
        effectList(effects.cognitive) && `### Cognitive\n\n${cite(effects.notes?.cognitive)}\n\n${effectList(effects.cognitive)}`,
        effectList(effects.physical) && `### Physical\n\n${cite(effects.notes?.physical)}\n\n${effectList(effects.physical)}`,
      ].filter(Boolean).join("\n\n").replace(/\n{3,}/g, "\n\n"),
    });
  }

  const pharmacology = article.pharmacology;
  if (pharmacology) {
    parts.push({
      heading: "Pharmacology",
      body: [
        cite(pharmacology.summary ?? pharmacology.pharmacodynamics),
        pharmacology.summary && pharmacology.pharmacodynamics ? cite(pharmacology.pharmacodynamics) : "",
        table(
          ["Target", "Action", "Affinity", "Efficacy"],
          (pharmacology.binding_sites ?? []).map((site) => [site.target, site.tag ?? "", site.affinity ?? "", site.efficacy ?? ""]),
        ),
        pharmacology.pharmacokinetics ? `### Pharmacokinetics\n\n${cite(pharmacology.pharmacokinetics)}` : "",
        pharmacology.metabolites?.length ? `Metabolites: ${pharmacology.metabolites.map(inline).join(", ")}` : "",
      ].filter(Boolean).join("\n\n"),
    });
  }

  const comparisons = article.comparisons ?? [];
  if (comparisons.length) {
    parts.push({ heading: "Comparisons", body: bulletList(comparisons.map((item) => `**${inline(item.drug)}**: ${inline(cite(item.comparison))}`)) });
  }

  const interactions = article.interactions;
  if (interactions) {
    parts.push({
      heading: "Interactions",
      body: [
        interactions.dangerous?.length ? `### Dangerous\n\n${bulletList(interactions.dangerous.map(inline))}` : "",
        interactions.unsafe?.length ? `### Unsafe\n\n${bulletList(interactions.unsafe.map(inline))}` : "",
        interactions.caution?.length ? `### Caution\n\n${bulletList(interactions.caution.map(inline))}` : "",
      ].filter(Boolean).join("\n\n"),
    });
  }

  const tolerance = article.tolerance;
  if (tolerance) {
    parts.push({
      heading: "Tolerance",
      body: bulletList([
        tolerance.full_tolerance && `Full tolerance: ${inline(cite(tolerance.full_tolerance))}`,
        tolerance.half_tolerance && `Half tolerance: ${inline(cite(tolerance.half_tolerance))}`,
        tolerance.baseline_tolerance && `Baseline: ${inline(cite(tolerance.baseline_tolerance))}`,
        tolerance.cross_tolerance?.length ? `Cross-tolerance: ${tolerance.cross_tolerance.map(inline).join(", ")}` : null,
      ]),
    });
  }

  const harm = article.harm_potential as Record<string, unknown> | undefined;
  if (harm) {
    const risk = (label: string, value: unknown) => {
      if (!value || typeof value !== "object") return null;
      const { level, description } = value as { level?: string | null; description?: string };
      const text = [level ? humanize(level) : "", description ? inline(cite(description)) : ""].filter(Boolean).join(". ");
      return text ? `${label}: ${text}` : null;
    };
    const addiction = (harm.addiction ?? {}) as Record<string, unknown>;
    const toxicity = (harm.toxicity ?? {}) as Record<string, unknown>;
    const toxicityText = (value: unknown) =>
      typeof value === "string" ? inline(cite(value)) : value && typeof value === "object" && "description" in value ? inline(cite((value as { description?: string }).description)) : "";
    parts.push({
      heading: "Harm potential",
      body: bulletList([
        risk("Psychological addiction", addiction.psychological),
        risk("Physical dependence", addiction.physical_dependence),
        risk("Psychosis", harm.psychosis),
        risk("Seizure", harm.seizure),
        toxicityText(toxicity.carcinogenicity) && `Carcinogenicity: ${toxicityText(toxicity.carcinogenicity)}`,
        typeof toxicity.organ_toxicity === "string" && toxicity.organ_toxicity ? `Organ toxicity: ${inline(cite(toxicity.organ_toxicity))}` : null,
        ...(Array.isArray(toxicity.organ_toxicity)
          ? (toxicity.organ_toxicity as Array<{ system: string; findings: string }>).map((entry) => `Organ toxicity (${inline(entry.system)}): ${inline(cite(entry.findings))}`)
          : []),
        typeof toxicity.other === "string" && toxicity.other ? `Other toxicity: ${inline(cite(toxicity.other))}` : null,
      ]),
    });
  }

  const history = article.history_culture;
  if (history && (history.content || history.sections?.length)) {
    parts.push({
      heading: "History and culture",
      body: [
        cite(history.content),
        ...(history.sections ?? []).map((section) => [
          `### ${inline(section.heading)}`,
          cite(section.content),
          ...(section.subsections ?? []).map((sub) => `#### ${inline(sub.heading)}\n\n${cite(sub.content)}`),
        ].filter(Boolean).join("\n\n")),
      ].filter(Boolean).join("\n\n"),
    });
  }

  const legality = article.legality;
  if (legality) {
    parts.push({
      heading: "Legality",
      body: [
        legality.international?.length ? `International: ${legality.international.map((entry) => inline(cite(entry))).join("; ")}` : "",
        table(
          ["Jurisdiction", "Status", "Notes"],
          Object.entries(legality.countries ?? {}).map(([country, entry]) => [country, cite(entry.status), cite(entry.notes)]),
        ),
      ].filter(Boolean).join("\n\n"),
    });
  }

  parts.push({
    heading: "References",
    body: numberedCitations(numbering.numberedReferences.map((reference) => ({
      number: reference.number,
      text: reference.apaTextResolved,
      url: reference.url ?? (reference.doi ? `https://doi.org/${reference.doi}` : null),
    }))),
  });

  return sections(parts);
}

// ------------------------------------------------------------------- effect

type EffectInput = {
  name: string;
  slug: string;
  summary?: string;
  tags?: string[];
  long_summary_raw?: string;
  long_summary_ast?: unknown;
  description_raw?: string;
  description_ast?: unknown;
  analysis_raw?: string;
  analysis_ast?: unknown;
  style_variations_raw?: string;
  style_variations_ast?: unknown;
  personal_commentary_raw?: string;
  personal_commentary_ast?: unknown;
  see_also?: Array<{ location: string; title: string }>;
  external_links?: Array<{ url: string; title: string }>;
  citations?: RawEffectCitation[];
};

function citationList(citations: RawEffectCitation[] | undefined): string {
  const items = projectEffectCitations({ citations: citations ?? [] }).references.items;
  return numberedCitations(items.map((item) => ({ number: item.number, text: item.label, url: item.url })));
}

export function renderEffectBody(effect: EffectInput, context: RenderContext): string {
  const vcode = (ast: unknown, raw: string | undefined) =>
    vcodeToMarkdown({ ast, raw, citations: effect.citations, origin: context.origin });
  return sections([
    { heading: "Summary", body: paragraph(effect.summary) },
    { heading: "Overview", body: vcode(effect.long_summary_ast, effect.long_summary_raw) },
    { heading: "Description", body: vcode(effect.description_ast, effect.description_raw) },
    { heading: "Analysis", body: vcode(effect.analysis_ast, effect.analysis_raw) },
    { heading: "Style variations", body: vcode(effect.style_variations_ast, effect.style_variations_raw) },
    { heading: "Personal commentary", body: vcode(effect.personal_commentary_ast, effect.personal_commentary_raw) },
    { heading: "Tags", body: (effect.tags ?? []).map(inline).join(", ") },
    {
      heading: "See also",
      body: bulletList((effect.see_also ?? []).map((link) => `[${inline(link.title)}](${absoluteUrl(context.origin, link.location)})`)),
    },
    {
      heading: "External links",
      body: bulletList((effect.external_links ?? []).filter((link) => /^https?:\/\//i.test(link.url)).map((link) => `[${inline(link.title)}](${link.url})`)),
    },
    { heading: "References", body: citationList(effect.citations) },
  ]);
}

// ------------------------------------------------------------------- report

export function reportLicense(report: Pick<TripReport, "license">): string {
  return resolveTripReportLicense(report.license) === "public-domain"
    ? "Public domain"
    : "All rights reserved by the report's author; quote with attribution only";
}

export function renderReportBody(report: TripReport, context: RenderContext): string {
  const subject = report.subject ?? ({} as TripReport["subject"]);
  const timeline = (entries: TripReport["onset"] | undefined) =>
    (entries ?? []).map((entry) => `- ${entry.time ? `**${inline(entry.time)}**: ` : ""}${inline(entry.description)}`).join("\n");
  const author = subject.profile_key
    ? `[${inline(subject.name)}](${absoluteUrl(context.origin, `/contributors/${encodeURIComponent(subject.profile_key)}`)})`
    : inline(subject.name);
  return sections([
    {
      heading: "Report details",
      body: bulletList([
        subject.name && `Author: ${author}`,
        subject.trip_date && `Date: ${inline(subject.trip_date)}`,
        subject.age && `Age: ${inline(subject.age)}`,
        subject.gender && `Gender: ${inline(subject.gender)}`,
        subject.height && `Height: ${inline(subject.height)}`,
        subject.weight && `Weight: ${inline(subject.weight)}`,
        subject.medications && `Medications: ${inline(subject.medications)}`,
        subject.setting && `Setting: ${inline(subject.setting)}`,
      ]),
    },
    { heading: "Substances", body: table(["Substance", "Dose", "Route"], (report.substances ?? []).map((item) => [item.name, item.dose ?? "", item.roa ?? ""])) },
    { heading: "Introduction", body: paragraph(report.introduction) },
    { heading: "Onset", body: timeline(report.onset) },
    { heading: "Peak", body: timeline(report.peak) },
    { heading: "Offset", body: timeline(report.offset) },
    { heading: "Conclusion", body: paragraph(report.conclusion) },
    { heading: "Tags", body: (report.tags ?? []).map(inline).join(", ") },
  ]);
}

// ------------------------------------------------------------------ article

type ArticleInput = {
  title: string;
  slug: string;
  shortDescription?: string;
  publicationDate?: string;
  authors?: string[];
  tags?: string[];
  body_raw: string;
  body_ast?: unknown;
  bodyFormat?: "vcode" | "markdown";
  citations?: Array<{ url: string; text: string }>;
};

export function renderArticleBody(article: ArticleInput, context: RenderContext): string {
  const body = article.bodyFormat === "markdown"
    ? paragraph(article.body_raw)
    : vcodeToMarkdown({ ast: article.body_ast, raw: article.body_raw, citations: article.citations, origin: context.origin });
  return [
    bulletList([
      article.authors?.length ? `Authors: ${article.authors.map(inline).join(", ")}` : null,
      article.publicationDate && `Published: ${inline(article.publicationDate)}`,
      article.tags?.length ? `Tags: ${article.tags.map(inline).join(", ")}` : null,
    ]),
    article.shortDescription ? `*${inline(article.shortDescription)}*` : "",
    body,
    sections([{ heading: "References", body: citationList(article.citations) }]),
  ].filter(Boolean).join("\n\n");
}

// -------------------------------------------------------------- replication

type ReplicationInput = {
  slug: string;
  title: string;
  artist?: string | null;
  artist_url?: string | null;
  type?: string;
  effect_slug?: string | null;
  effect_tags?: string[];
  url?: string | null;
  format?: string;
  created_at?: string;
  date_info?: { value?: string } | null;
  rights_status?: string;
  license_name?: string;
  license_url?: string;
  credit_line?: string;
  source_url?: string;
  rightsholder?: string;
};

export function renderReplicationBody(replication: ReplicationInput, context: RenderContext, effectName?: string | null): string {
  const effect = replication.effect_slug && replication.effect_slug !== "unknown"
    ? `[${inline(effectName ?? replication.effect_slug)}](${absoluteUrl(context.origin, `/effects/${replication.effect_slug}`)})`
    : null;
  return sections([
    {
      heading: "Details",
      body: bulletList([
        replication.artist && `Artist: ${replication.artist_url ? `[${inline(replication.artist)}](${replication.artist_url})` : inline(replication.artist)}`,
        replication.type && `Media type: ${inline(replication.type)}`,
        replication.format && `Format: ${inline(replication.format)}`,
        effect && `Replicates the effect: ${effect}`,
        replication.effect_tags?.length ? `Effect tags: ${replication.effect_tags.map(inline).join(", ")}` : null,
        replication.date_info?.value && `Date: ${inline(replication.date_info.value)}`,
        replication.url && /^https?:\/\//i.test(replication.url) ? `Media: <${replication.url}>` : null,
      ]),
    },
    {
      heading: "Rights",
      body: bulletList([
        `Status: ${inline(replication.rights_status ?? "unknown")}`,
        replication.license_name && `License: ${replication.license_url ? `[${inline(replication.license_name)}](${replication.license_url})` : inline(replication.license_name)}`,
        replication.credit_line && `Credit: ${inline(replication.credit_line)}`,
        replication.rightsholder && `Rightsholder: ${inline(replication.rightsholder)}`,
        replication.source_url && /^https?:\/\//i.test(replication.source_url) ? `Source: <${replication.source_url}>` : null,
      ]),
    },
  ]);
}

// ----------------------------------------------------------------- category

export function renderCategoryBody(detail: CategoryDetail, context: RenderContext): string {
  const groups = detail.groups.map((group) => ({
    heading: inline(group.name) || "Substances",
    level: 2 as const,
    body: bulletList(group.drugs.map((drug) => `[${inline(drug.name)}](${absoluteUrl(context.origin, `/${drug.slug}`)})${drug.alias ? ` (${inline(drug.alias)})` : ""}`)),
  }));
  return [`${detail.total} substances in this category.`, sections(groups)].filter(Boolean).join("\n\n");
}

// ------------------------------------------------------------------- indexes

export type IndexEntry = { name: string; path: string; summary?: string | null };

export function renderIndexBody(entries: IndexEntry[], context: RenderContext, intro?: string): string {
  return [
    intro ?? "",
    `${entries.length} entries.`,
    bulletList(entries.map((entry) => {
      const summary = entry.summary ? inline(entry.summary) : "";
      const short = summary.length > 200 ? `${summary.slice(0, 197).trimEnd()}...` : summary;
      return `[${inline(entry.name)}](${absoluteUrl(context.origin, entry.path)})${short ? `: ${short}` : ""}`;
    })),
  ].filter(Boolean).join("\n\n");
}
