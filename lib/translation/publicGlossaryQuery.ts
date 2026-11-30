import { glossaryLanguage, glossaryLanguages } from "../../src/features/language-glossary/languageGlossary";
import { glossaryHref } from "../../src/features/language-glossary/glossaryRoutes";
import type { PublicGlossaryDataEntry } from "./publicGlossaryData";

export const GLOSSARY_QUERY_MAX_LIMIT = 1000;
const TEXT_MAX_LENGTH = 160;
const KIND_PATTERN = /^[a-z][a-z:-]{0,47}$/;

export type GlossaryQuery = {
  locale?: string;
  term?: string;
  q?: string;
  kinds?: string[];
  limit?: number;
  offset: number;
};

export type GlossaryQueryResult =
  | { ok: true; query: GlossaryQuery }
  | { ok: false; code: "invalid_request" | "unsupported_locale"; message: string };

function textParameter(params: URLSearchParams, name: string): string | undefined | null {
  const value = params.get(name)?.trim();
  if (!value) return undefined;
  if (value.length > TEXT_MAX_LENGTH || /\p{Cc}/u.test(value)) return null;
  return value;
}

function integerParameter(params: URLSearchParams, name: string, min: number, max: number): number | undefined | null {
  const raw = params.get(name)?.trim();
  if (!raw) return undefined;
  if (!/^\d{1,7}$/.test(raw)) return null;
  const value = Number(raw);
  return value >= min && value <= max ? value : null;
}

export function publishedGlossaryLanguages(entries: readonly PublicGlossaryDataEntry[]): string[] {
  return [...new Set(entries.map((entry) => entry.locale))].sort();
}

export function supportedGlossaryLocales(published: readonly string[]): string[] {
  return [...new Set([...published, ...glossaryLanguages.map((language) => language.code)])].sort();
}

export function resolveGlossaryLocale(requested: string, published: readonly string[]): string | undefined {
  const lower = requested.toLowerCase();
  return published.find((code) => code.toLowerCase() === lower)
    ?? glossaryLanguages.find((language) => language.code.toLowerCase() === lower)?.code;
}

export function parseGlossaryQuery(
  params: URLSearchParams,
  published: readonly string[],
  options: { defaultLocale?: string; allowEnglish?: boolean } = {},
): GlossaryQueryResult {
  const requested = params.get("locale")?.trim() || options.defaultLocale || "";
  let locale: string | undefined;
  if (requested) {
    locale = options.allowEnglish && requested.toLowerCase() === "en" ? "en" : resolveGlossaryLocale(requested, published);
    if (!locale) {
      return {
        ok: false,
        code: "unsupported_locale",
        message: `No glossary is published for ${JSON.stringify(requested)}. Use one of: ${supportedGlossaryLocales(published).join(", ")}.`,
      };
    }
  }
  const term = textParameter(params, "term");
  const q = textParameter(params, "q");
  if (term === null || q === null) {
    return { ok: false, code: "invalid_request", message: `term and q take 1 to ${TEXT_MAX_LENGTH} characters.` };
  }
  const kindParam = params.get("kind")?.trim();
  const kinds = kindParam ? [...new Set(kindParam.split(",").map((kind) => kind.trim()).filter(Boolean))] : undefined;
  if (kinds && (!kinds.length || kinds.some((kind) => !KIND_PATTERN.test(kind)))) {
    return { ok: false, code: "invalid_request", message: "kind takes one or more comma-separated kinds, for example effect-name or enum:dose-tier." };
  }
  const limit = integerParameter(params, "limit", 1, GLOSSARY_QUERY_MAX_LIMIT);
  const offset = integerParameter(params, "offset", 0, 1_000_000);
  if (limit === null || offset === null) {
    return { ok: false, code: "invalid_request", message: `limit takes 1 to ${GLOSSARY_QUERY_MAX_LIMIT}; offset takes a nonnegative integer.` };
  }
  return { ok: true, query: { locale, term, q, kinds, limit, offset: offset ?? 0 } };
}

type Searchable = { term: string; kind: string; rendering?: string; variants?: readonly string[]; aliases?: readonly string[]; definition?: string | null };

export function matchesGlossaryQuery(entry: Searchable, query: Pick<GlossaryQuery, "term" | "q" | "kinds">): boolean {
  if (query.kinds && !query.kinds.includes(entry.kind)) return false;
  if (query.term) {
    const wanted = query.term.toLowerCase();
    const names = [entry.term, ...(entry.aliases ?? [])];
    if (!names.some((name) => name.toLowerCase() === wanted)) return false;
  }
  if (query.q) {
    const needle = query.q.toLowerCase();
    const haystack = [entry.term, entry.rendering ?? "", ...(entry.variants ?? []), ...(entry.aliases ?? [])];
    if (!haystack.some((text) => text.toLowerCase().includes(needle))) return false;
  }
  return true;
}

export function pageGlossaryQuery<T>(rows: readonly T[], query: Pick<GlossaryQuery, "limit" | "offset">) {
  const end = query.limit === undefined ? rows.length : query.offset + query.limit;
  const page = rows.slice(query.offset, end);
  return {
    page,
    total: rows.length,
    nextOffset: end < rows.length ? end : null,
  };
}

export function hasGlossaryFilter(query: GlossaryQuery): boolean {
  return Boolean(query.term || query.q || query.kinds || query.limit !== undefined || query.offset);
}

const absolute = (siteUrl: string, href: string) => (href.startsWith("https://") ? href : `${siteUrl}${href}`);

const cell = (text: string) => text.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();

function filterLine(query: GlossaryQuery, shown: number, total: number, nextOffset: number | null): string[] {
  if (!hasGlossaryFilter(query)) return [];
  const parts = [
    query.term ? `term=${query.term}` : "",
    query.q ? `q=${query.q}` : "",
    query.kinds ? `kind=${query.kinds.join(",")}` : "",
    query.limit !== undefined ? `limit=${query.limit}` : "",
    query.offset ? `offset=${query.offset}` : "",
  ].filter(Boolean);
  return [`Filtered by ${parts.join(", ")}: showing ${shown} of ${total} matching terms${nextOffset === null ? "." : `; the next page starts at offset=${nextOffset}.`}`, ""];
}

export function renderGlossaryLanguageMarkdown(input: {
  locale: string;
  siteUrl: string;
  entries: readonly PublicGlossaryDataEntry[];
  query: GlossaryQuery;
}): string {
  const language = glossaryLanguage(input.locale);
  const name = language ? `${language.name} (${input.locale})` : input.locale;
  const matched = input.entries.filter((entry) => matchesGlossaryQuery(entry, input.query));
  const { page, total, nextOffset } = pageGlossaryQuery(matched, input.query);
  const lines = [
    `# dose.wiki translation glossary: ${name}`,
    "",
    `Approved ${language?.name ?? input.locale} renderings of the fixed English vocabulary used on dose.wiki. Use the rendering for the English term; the other accepted forms are also correct. Drafts are not included.`,
    "",
    `- Approved terms: ${input.entries.length}`,
    `- JSON: ${input.siteUrl}/api/v1/glossary?locale=${encodeURIComponent(input.locale)}`,
    `- Page: ${absolute(input.siteUrl, glossaryHref(input.locale))}`,
    "- Filters: term (exact English term or alias), q (substring of any name), kind (comma-separated), limit, offset",
    "- Review: reviewed means a person approved the current rendering; unverified means it was approved before review was recorded per term.",
    "",
    ...filterLine(input.query, page.length, total, nextOffset),
  ];
  if (!page.length) {
    lines.push(input.entries.length ? "No terms match these filters." : "No approved terms are published for this language yet.");
    return `${lines.join("\n")}\n`;
  }
  lines.push("| English term | Kind | Rendering | Also accepted | English aliases | Review |", "| --- | --- | --- | --- | --- | --- |");
  for (const entry of page) {
    lines.push(`| ${cell(entry.term)} | ${cell(entry.kind)} | ${cell(entry.rendering)} | ${cell(entry.variants.join("; "))} | ${cell(entry.aliases.join("; "))} | ${entry.provenance === "human_review" ? "reviewed" : "unverified"} |`);
  }
  return `${lines.join("\n")}\n`;
}

export function renderGlossaryReferenceMarkdown(input: {
  siteUrl: string;
  definitions: readonly { term: string; kind: string; gloss: string }[];
  query: GlossaryQuery;
}): string {
  const matched = input.definitions.filter((entry) => matchesGlossaryQuery(entry, input.query));
  const { page, total, nextOffset } = pageGlossaryQuery(matched, input.query);
  const lines = [
    "# dose.wiki glossary: English reference",
    "",
    "What each fixed term means on dose.wiki. Translations of these terms are listed per language.",
    "",
    `- Terms: ${input.definitions.length}`,
    `- Page: ${input.siteUrl}/glossary`,
    `- Languages: ${input.siteUrl}/glossary.md`,
    "",
    ...filterLine(input.query, page.length, total, nextOffset),
  ];
  if (!page.length) {
    lines.push("No terms match these filters.");
    return `${lines.join("\n")}\n`;
  }
  lines.push("| English term | Kind | Meaning on dose.wiki |", "| --- | --- | --- |");
  for (const entry of page) lines.push(`| ${cell(entry.term)} | ${cell(entry.kind)} | ${cell(entry.gloss)} |`);
  return `${lines.join("\n")}\n`;
}

export function renderGlossaryIndexMarkdown(input: {
  siteUrl: string;
  entries: readonly PublicGlossaryDataEntry[];
}): string {
  const counts = new Map<string, number>();
  for (const entry of input.entries) counts.set(entry.locale, (counts.get(entry.locale) ?? 0) + 1);
  const lines = [
    "# dose.wiki translation glossaries",
    "",
    "Approved renderings of the fixed English vocabulary of dose.wiki, one list per language. Each list is Markdown; the same rows are available as JSON.",
    "",
    "Look up one term: /glossary.md?locale={code}&term={English term}. Search: &q={text}. Filter: &kind={kind}. Page: &limit={n}&offset={n}.",
    "",
    `- English definitions: ${input.siteUrl}/glossary.md?locale=en`,
    `- Every language as JSON: ${input.siteUrl}/api/v1/glossary`,
    `- OpenAPI: ${input.siteUrl}/api/v1/openapi.json`,
    "",
    "| Language | Code | Approved terms | Markdown | JSON |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const language of glossaryLanguages) {
    const code = encodeURIComponent(language.code);
    lines.push(`| ${cell(language.name)} | ${language.code} | ${counts.get(language.code) ?? 0} | ${input.siteUrl}/glossary.md?locale=${code} | ${input.siteUrl}/api/v1/glossary?locale=${code} |`);
  }
  return `${lines.join("\n")}\n`;
}
