import { carriesRendering, isExactTerm } from "../../scripts/translation/glossary-use.mjs";
import { mentionsTerm, termFragments } from "../../scripts/translation/term-match.mjs";

export type GlossaryRendering = { term: string; target: string; variants?: readonly string[]; labelOnly?: boolean };
export type GlossaryMention = GlossaryRendering & { approved: boolean; revision: string };

export function mentionedTerms<T extends { term: string; labelOnly?: boolean }>(source: string, terms: readonly T[]): T[] {
  const folded = source.toLowerCase();
  return terms.filter((entry) => entry.labelOnly
    ? isExactTerm(source, entry.term)
    : termFragments(entry.term).every((fragment) => folded.includes(fragment.toLowerCase())) && mentionsTerm(source, entry.term));
}

export function findGlossaryConflicts<T extends GlossaryRendering>(source: string, target: string, approved: readonly T[], exceptions: readonly string[] = []): T[] {
  const excused = new Set(exceptions);
  return mentionedTerms(source, approved).filter((entry) => entry.target.trim() && !carriesRendering(target, entry.target, entry) && !excused.has(entry.term));
}

export function glossaryConflictMessage(conflict: GlossaryRendering): string {
  const alternatives = (conflict.variants ?? []).filter((variant) => variant.trim());
  return alternatives.length
    ? `This sentence mentions ${conflict.term} (${conflict.target}, or ${alternatives.join(", ")}). Your wording uses none of them.`
    : `This sentence mentions ${conflict.term} (${conflict.target}). Your wording does not use it.`;
}
