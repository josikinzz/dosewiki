import "server-only";
import { publicDataCache } from "../data/publicData.cache";
import { PUBLIC_DATA_CACHE_TAGS } from "../data/publicData.cacheTags";
import releases from "../../src/i18n/languageReleases.json";
import {
  glossaryLanguage,
  glossaryLanguages,
  projectGlossary,
  type GlossaryExample,
  type PublicGlossaryEntry,
  type Rendering,
} from "../../src/features/language-glossary/languageGlossary";
import { createDataPublicDataReadAdapter } from "../data/publicData.reads";
import { glossaryLocales } from "./glossary";
import { getPostgresClient } from "../postgres/runtime/backend";
import {
  PUBLIC_GLOSSARY_RENDERING_SELECT,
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

export async function readPublicGlossaryRenderings(
  locales: readonly string[],
): Promise<Map<string, Rendering[]>> {
  const rows = await getPostgresClient().sql<Record<string, unknown>>(
    `${PUBLIC_GLOSSARY_RENDERING_SELECT} WHERE g."locale" = ANY($1::text[]) ORDER BY g."locale", g."term"`,
    [[...locales]],
  );
  const byLocale = new Map<string, Rendering[]>();
  for (const row of rows) {
    const locale = String(row.locale);
    const list = byLocale.get(locale);
    if (list) list.push(publicGlossaryRendering(row));
    else byLocale.set(locale, [publicGlossaryRendering(row)]);
  }
  return byLocale;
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
  async (locale: string): Promise<Rendering[]> =>
    (await readPublicGlossaryRenderings([locale])).get(locale) ?? [],
  ["public-language-glossary-rows-v1"],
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
      readPublicGlossaryRenderings([locale]).then((byLocale) => byLocale.get(locale) ?? []),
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
    entries,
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
  const [renderings, required] = await Promise.all([
    readPublicGlossaryRenderings([locale]),
    readRequiredGlossaryTerms(),
  ]);
  const rows = renderings.get(locale) ?? [];
  return rows.length ? readinessFor(locale, required, rows) : null;
}

export const readPublicLanguageDirectory = publicDataCache(
  async () => {
    const codes = glossaryLanguages.map((language) => language.code);
    const [summaries, required, renderings] = await Promise.all([
      glossaryLocales(codes),
      collectRequiredTerms(),
      readPublicGlossaryRenderings(codes),
    ]);
    return summaries.flatMap(({ locale }) => {
      const language = glossaryLanguage(locale);
      const rows = renderings.get(locale) ?? [];
      if (!language || !rows.length) return [];
      const readiness = readinessFor(locale, required, rows);
      return [{ ...language, href: readiness.href, readiness: readiness.state }];
    });
  },
  ["public-language-directory"],
  { revalidate: 60 },
);
