import { createHash } from "node:crypto";

import { glossaryMatcher, type GlossaryUse, type GlossaryUses, type MatchCase } from "../../scripts/translation/glossary-use.mjs";
import type { TranslationLocale } from "../../scripts/translation/locales.mjs";

export const SEGMENT_STAMP_REVISION = "segment-stamp-1";

export type SegmentGlossaryTerms = Readonly<Record<string, string>>;

export type SegmentStamp = { version: string; terms: SegmentGlossaryTerms };

export type GlossaryRowPrompt = {
  term: string;
  target: string;
  kind: string;
  variants: readonly string[];
  labelOnly: boolean;
  matchCase: MatchCase;
  note: string;
  gloss: string;
};

export type SegmentStampRow = { segment_version: string | null; prompt_version: string };

export type SegmentStamper = {
  readonly base: string;
  readonly digests: Readonly<Record<string, string>>;
  matchedTerms(source: string): readonly string[];
  stamp(source: string): SegmentStamp;
  stampOfTerms(terms: readonly string[]): SegmentStamp;
};

const digest = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 16);

const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function glossaryRowPrompt(
  term: string,
  target: string,
  kind: string,
  use: GlossaryUse | undefined,
  gloss: string | undefined,
): GlossaryRowPrompt {
  return {
    term,
    target,
    kind,
    variants: use?.variants ?? [],
    labelOnly: use?.labelOnly === true,
    matchCase: use?.matchCase ?? "auto",
    note: use?.note ?? "",
    gloss: gloss ?? "",
  };
}

export function glossaryRowDigest(row: GlossaryRowPrompt): string {
  return digest(JSON.stringify(["glossary-row-1", row.term, row.target, row.kind, [...row.variants], row.labelOnly, row.matchCase, row.note, row.gloss]));
}

export function segmentStampBase(locale: Pick<TranslationLocale, "code" | "systemPrompt">, model: string, styleGuideRevision = ""): string {
  return digest(JSON.stringify([SEGMENT_STAMP_REVISION, model, locale.code, locale.systemPrompt, styleGuideRevision]));
}

export function segmentVersionOf(base: string, terms: SegmentGlossaryTerms): string {
  const entries = Object.entries(terms).sort(([a], [b]) => byCodeUnit(a, b));
  return digest(`${base}\u0000${JSON.stringify(entries)}`);
}

export function createSegmentStamper(input: {
  locale: Pick<TranslationLocale, "code" | "systemPrompt">;
  model: string;
  styleGuideRevision?: string;
  glossary: Readonly<Record<string, string>>;
  kinds: Readonly<Record<string, string>>;
  uses: GlossaryUses;
  glosses: Readonly<Record<string, string>>;
}): SegmentStamper {
  const { glossary, kinds, uses, glosses } = input;
  const base = segmentStampBase(input.locale, input.model, input.styleGuideRevision);
  const digests: Record<string, string> = {};
  for (const [term, target] of Object.entries(glossary)) {
    digests[term] = glossaryRowDigest(glossaryRowPrompt(term, target, kinds[term] ?? "", uses[term], glosses[term]));
  }
  const termsIn = glossaryMatcher(glossary, uses, kinds);
  const memo = new Map<string, SegmentStamp>();
  const stampOfTerms = (terms: readonly string[]): SegmentStamp => {
    const key = terms.join("\u0000");
    let stamp = memo.get(key);
    if (!stamp) {
      const matched = Object.fromEntries(terms.filter((term) => digests[term] !== undefined).map((term) => [term, digests[term]]));
      stamp = { version: segmentVersionOf(base, matched), terms: matched };
      memo.set(key, stamp);
    }
    return stamp;
  };
  return {
    base,
    digests,
    matchedTerms: termsIn,
    stamp: (source) => stampOfTerms(termsIn(source)),
    stampOfTerms,
  };
}

export function isSegmentCurrent(row: SegmentStampRow, expectedVersion: string, languageVersion: string): boolean {
  return row.segment_version ? row.segment_version === expectedVersion : row.prompt_version === languageVersion;
}
