import "server-only";
import { publicDataCache } from "../data/publicData.cache";
import { PUBLIC_DATA_CACHE_TAGS } from "../data/publicData.cacheTags";
import releases from "../../src/i18n/languageReleases.json";
import {
  glossaryLanguage,
  glossaryLanguages,
  projectGlossary,
  sortByReviewPriority,
  type GlossaryExample,
  type PublicGlossaryEntry,
  type Rendering,
} from "../../src/features/language-glossary/languageGlossary";
import { createDataPublicDataReadAdapter } from "../data/publicData.reads";
import { getPostgresClient } from "../postgres/runtime/backend";
import {
  PUBLIC_GLOSSARY_RENDERING_SELECT,
  RANKED_GLOSSARY_RENDERINGS,
  publicGlossaryRendering,
} from "./publicGlossaryRendering";
import { readGlosses } from "./glossaryGloss";
import { collectGlossaryTerms, type GlossaryTerm } from "./glossaryTerms";
import { languageReadiness, type LanguageRelease } from "./languageReadiness";
import { readGlossaryExamples } from "./glossaryExamples";

type GlossaryExampleEntry = Parameters<typeof readGlossaryExamples>[1][number] & {
  variants?: readonly string[];
  labelOnly?: boolean;
};

type PublicGloss = { term: string; kind: string; gloss: string };

const GLOSSARY_ROWS_REVALIDATE_SECONDS = 60;
const GLOSSARY_EXAMPLES_REVALIDATE_SECONDS = 300;
const GLOSSARY_ROW_TAGS = [PUBLIC_DATA_CACHE_TAGS.all];
const GLOSSARY_EXAMPLE_TAGS = [PUBLIC_DATA_CACHE_TAGS.all];

type RankedRendering = Rendering & {
  termContributors: number;
  languageContributors: number;
};

async function readRankedRenderings(locales: readonly string[]) {
  const rows = await getPostgresClient().sql<Record<string, unknown>>(
    RANKED_GLOSSARY_RENDERINGS,
    [[...locales]],
  );
  const byLocale = new Map<string, RankedRendering[]>();
  for (const row of rows) {
    const locale = String(row.locale);
    const list = byLocale.get(locale) ?? [];
    list.push({
      ...publicGlossaryRendering(row),
      termContributors: Number(row.term_contributors),
      languageContributors: Number(row.language_contributors),
    });
    byLocale.set(locale, list);
  }
  return byLocale;
}

async function readRenderings(locale: string): Promise<Rendering[]> {
  const rows = await getPostgresClient().sql<Record<string, unknown>>(
    `${PUBLIC_GLOSSARY_RENDERING_SELECT} WHERE g."locale" = $1 ORDER BY g."term"`,
    [locale],
  );
  return rows.map(publicGlossaryRendering);
}

function uncachedReads() {
  return createDataPublicDataReadAdapter();
}

function corpusReads() {
  const reads = uncachedReads();
  return {
    getPublicSubstanceDocuments: () =>
      reads.getPublicTranslationSubstanceDocuments?.() ?? reads.getPublicSubstanceDocuments(),
    getPublicEffectArticles: () => reads.getPublicEffectArticles(),
    getPublishedEffectIndexArticles: () => reads.getPublishedEffectIndexArticles(),
  };
}

function collectRequiredTerms(): Promise<GlossaryTerm[]> {
  return collectGlossaryTerms(uncachedReads());
}

export const readRequiredGlossaryTerms = publicDataCache(
  collectRequiredTerms,
  ["public-glossary-required-terms-v2"],
  { revalidate: 300, tags: [PUBLIC_DATA_CACHE_TAGS.all, PUBLIC_DATA_CACHE_TAGS.effects] },
);

export const readPublicGlosses = publicDataCache(
  async (): Promise<PublicGloss[]> =>
    (await readGlosses()).map(({ term, kind, gloss }) => ({ term, kind, gloss })),
  ["public-glossary-glosses-v1"],
  { revalidate: GLOSSARY_ROWS_REVALIDATE_SECONDS, tags: GLOSSARY_ROW_TAGS },
);

const readLanguageGlossaryRows = publicDataCache(
  async (locale: string) => (await readRankedRenderings([locale])).get(locale) ?? [],
  ["public-language-glossary-rows-v2"],
  { revalidate: GLOSSARY_ROWS_REVALIDATE_SECONDS, tags: GLOSSARY_ROW_TAGS },
);

function projectLanguageGlossary(
  rows: readonly Rendering[],
  glosses: readonly PublicGloss[],
  required: readonly GlossaryTerm[],
): PublicGlossaryEntry[] {
  const definitions = new Map(
    required.map((row) => [row.term, { ...row, gloss: "" }]),
  );
  for (const row of glosses) definitions.set(row.term, row);
  return projectGlossary([...definitions.values()], rows);
}

const readLanguageGlossaryExamples = publicDataCache(
  async (locale: string): Promise<Record<string, GlossaryExample>> => {
    // The required terms and glosses come from their own shared entries, so
    // a miss here drains the corpus once (for the usage index), not twice.
    const [rows, glosses, required] = await Promise.all([
      readRenderings(locale),
      readPublicGlosses(),
      readRequiredGlossaryTerms(),
    ]);
    if (!rows.length) return {};
    const labelOnly = new Set(
      rows.filter((row) => row.label_only).map((row) => row.term),
    );
    const examples = await readGlossaryExamples(
      locale,
      projectLanguageGlossary(rows, glosses, required).map((entry): GlossaryExampleEntry => ({
        term: entry.term,
        target: entry.target,
        kind: entry.kind,
        variants: entry.variants,
        labelOnly: labelOnly.has(entry.term),
      })),
      corpusReads(),
    );
    return Object.fromEntries(examples);
  },
  ["public-language-glossary-examples-v1"],
  { revalidate: GLOSSARY_EXAMPLES_REVALIDATE_SECONDS, tags: GLOSSARY_EXAMPLE_TAGS },
);

function readinessFor(
  locale: string,
  required: readonly GlossaryTerm[],
  rows: readonly Rendering[],
) {
  const release =
    (releases as LanguageRelease[]).find((row) => row.locale === locale) ??
    null;
  return languageReadiness(
    locale,
    required.map((row) => row.term),
    rows,
    release,
  );
}

export async function readPublicLanguageGlossary(
  locale: string,
  options: { examples: boolean },
) {
  const language = glossaryLanguage(locale);
  if (!language) return null;
  const [rows, glosses, required, examples] = await Promise.all([
    readLanguageGlossaryRows(locale),
    readPublicGlosses(),
    readRequiredGlossaryTerms(),
    options.examples ? readLanguageGlossaryExamples(locale) : {},
  ]);
  if (!rows.length) return null;
  const entries = projectLanguageGlossary(rows, glosses, required).map((entry) => ({
    ...entry,
    example: examples[entry.term] ?? null,
  }));
  return {
    language,
    entries: sortByReviewPriority(entries, new Map(rows.map((row) => [row.term, row.termContributors]))),
    readiness: readinessFor(locale, required, rows),
  };
}

export async function readPublicLanguageGlossaryExamples(
  locale: string,
): Promise<Record<string, GlossaryExample> | null> {
  if (!glossaryLanguage(locale)) return null;
  return readLanguageGlossaryExamples(locale);
}

export async function readPublicReferenceGlossary(): Promise<PublicGlossaryEntry[]> {
  return projectGlossary(await readPublicGlosses(), []);
}

export async function readPublicLanguageReadiness(locale: string) {
  if (!glossaryLanguage(locale)) return null;
  const [rows, required] = await Promise.all([
    readRenderings(locale),
    readRequiredGlossaryTerms(),
  ]);
  return rows.length ? readinessFor(locale, required, rows) : null;
}

export const readPublicLanguageDirectory = publicDataCache(
  async () => {
    const [renderings, required] = await Promise.all([
      readRankedRenderings(glossaryLanguages.map((language) => language.code)),
      collectRequiredTerms(),
    ]);
    const requiredTerms = new Set(required.map((row) => row.term));
    const ranked = glossaryLanguages.flatMap((language) => {
      const rows = renderings.get(language.code);
      if (!rows?.length) return [];
      const readiness = readinessFor(language.code, required, rows);
      return [{
        destination: { ...language, href: readiness.href, readiness: readiness.state },
        contributors: rows[0].languageContributors,
        verified: rows.filter((row) => row.provenance === "human_review" && requiredTerms.has(row.term)).length,
        approved: rows.filter((row) => row.status === "approved").length,
      }];
    });
    return ranked.sort((a, b) =>
      b.contributors - a.contributors ||
      b.verified - a.verified ||
      b.approved - a.approved ||
      a.destination.name.localeCompare(b.destination.name, "en")
    ).map((row) => row.destination);
  },
  ["public-language-directory-v2"],
  { revalidate: GLOSSARY_ROWS_REVALIDATE_SECONDS, tags: GLOSSARY_ROW_TAGS },
);
