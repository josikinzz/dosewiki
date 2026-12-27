import "server-only";

import { stripMarkup } from "../../scripts/translation/markup.mjs";
import { findTerm } from "../../scripts/translation/term-match.mjs";
import { acceptedRenderings, isExactTerm, type MatchCase } from "../../scripts/translation/glossary-use.mjs";
import type { GlossaryExample } from "../../src/features/language-glossary/languageGlossary";
import { getPostgresClient } from "../postgres/runtime/backend";
import { activeBuildCorpusSnapshot } from "../postgres/runtime/buildCorpusSnapshot";
import type { GlossaryExampleCandidate, GlossaryUsageTerm } from "./glossaryUsage";

const ENGLISH_RADIUS = 60;
const ELLIPSIS = "…";

const readable = (text: string) => stripMarkup(text).replace(/\s+/g, " ").trim();
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function trimAround(text: string, start: number, end: number, radius: number): string {
  let from = Math.max(0, start - radius);
  let to = Math.min(text.length, end + radius);
  if (from > 0 && text[from - 1] !== " ") {
    const space = text.indexOf(" ", from);
    if (space !== -1 && space < start) from = space + 1;
  }
  if (to < text.length) {
    const space = text.lastIndexOf(" ", to);
    if (space >= end) to = space;
  }
  return `${from > 0 ? ELLIPSIS : ""}${text.slice(from, to).trim()}${to < text.length ? ELLIPSIS : ""}`;
}

type GlossaryExampleEntry = { term: string; target: string | null; kind?: string | null; variants?: readonly string[]; labelOnly?: boolean; matchCase?: MatchCase };

type TermHit = { index: number; text: string };

type ExampleHit = { candidate: GlossaryExampleCandidate; english: string; match: TermHit; translated: string };

const locate = (text: string, rendering: string) => new RegExp(escape(rendering), "iu").exec(text);

export function buildGlossaryExample(
  entry: GlossaryExampleEntry,
  candidates: readonly GlossaryExampleCandidate[],
  translations: ReadonlyMap<string, string>,
): GlossaryExample | null {
  const variants = entry.target ? acceptedRenderings(entry.target, entry).slice(1) : [];
  let fallback: ExampleHit | null = null;
  let variantHit: (ExampleHit & { rendering: RegExpExecArray }) | null = null;
  for (const candidate of candidates) {
    const stored = translations.get(candidate.hash);
    if (!stored?.trim()) continue;
    const english = readable(candidate.english);
    if (entry.labelOnly && !isExactTerm(english, entry.term)) continue;
    const match = entry.labelOnly ? { index: 0, text: english } : findTerm(english, entry.term, { matchCase: entry.matchCase, kind: entry.kind ?? undefined });
    if (!match) continue;
    const translated = readable(stored);
    const standard = entry.target ? locate(translated, entry.target) : null;
    if (standard || !entry.target) return glossaryExample(candidate, english, match, translated, standard);
    if (!variantHit) {
      const rendering = variants.map((variant) => locate(translated, variant)).find(Boolean);
      if (rendering) variantHit = { candidate, english, match, translated, rendering };
    }
    fallback ??= { candidate, english, match, translated };
  }
  if (variantHit !== null) return glossaryExample(variantHit.candidate, variantHit.english, variantHit.match, variantHit.translated, variantHit.rendering);
  return fallback ? glossaryExample(fallback.candidate, fallback.english, fallback.match, fallback.translated, null) : null;
}

function glossaryExample(
  candidate: GlossaryExampleCandidate,
  english: string,
  match: TermHit,
  translated: string,
  rendering: RegExpExecArray | null,
): GlossaryExample {
  const at = rendering
    ? rendering.index
    : Math.round((match.index / Math.max(1, english.length)) * translated.length);
  const radius = Math.max(12, Math.round((ENGLISH_RADIUS * translated.length) / Math.max(1, english.length)));
  return {
    english: trimAround(english, match.index, match.index + match.text.length, ENGLISH_RADIUS),
    target: trimAround(translated, at, at + (rendering?.[0].length ?? 0), radius),
    href: candidate.href,
  };
}

async function readExampleTranslations(locale: string, hashes: readonly string[]): Promise<Map<string, string>> {
  if (hashes.length === 0) return new Map();
  const snapshot = activeBuildCorpusSnapshot();
  if (snapshot) return snapshot.lookupTranslations(locale, hashes);
  const rows = await getPostgresClient().sql<{ hash: string; target: string }>(
    'SELECT "hash", "target" FROM "translationSegments" WHERE "locale" = $1 AND "hash" = ANY($2::text[])',
    [locale, [...hashes]],
  );
  return new Map(rows.map((row) => [row.hash, row.target]));
}

export async function readGlossaryExamples(
  locale: string,
  entries: readonly GlossaryExampleEntry[],
  readCandidates: (terms: readonly GlossaryUsageTerm[]) => Promise<Record<string, GlossaryExampleCandidate[]>>,
): Promise<Map<string, GlossaryExample>> {
  const candidates = await readCandidates(entries.map((entry) => ({ term: entry.term, kind: entry.kind })));
  const hashes = [...new Set(Object.values(candidates).flat().map((candidate) => candidate.hash))];
  const translations = await readExampleTranslations(locale, hashes);
  const examples = new Map<string, GlossaryExample>();
  for (const entry of entries) {
    const example = buildGlossaryExample(entry, candidates[entry.term] ?? [], translations);
    if (example) examples.set(entry.term, example);
  }
  return examples;
}
