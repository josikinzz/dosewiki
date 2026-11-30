import { carriesRendering } from "../../scripts/translation/glossary-use.mjs";
import type { MatchCase } from "../../scripts/translation/glossary-use.mjs";
import { termFinder } from "../../scripts/translation/term-match.mjs";

export type GlossaryRendering = { term: string; target: string; variants?: readonly string[]; labelOnly?: boolean; matchCase?: MatchCase; kind?: string };
export type GlossaryMention = GlossaryRendering & { approved: boolean; revision: string };

type MentionCandidate = { term: string; labelOnly?: boolean; matchCase?: MatchCase; kind?: string };

const finders = new WeakMap<readonly MentionCandidate[], (text: string) => MentionCandidate[]>();

export function mentionedTerms<T extends MentionCandidate>(source: string, terms: readonly T[]): T[] {
  let find = finders.get(terms);
  if (!find) {
    find = termFinder<MentionCandidate>(terms, (entry) => entry.term, (entry) => ({ labelOnly: entry.labelOnly === true, matchCase: entry.matchCase, kind: entry.kind }));
    finders.set(terms, find);
  }
  return find(source) as T[];
}

const subsets = new WeakMap<readonly object[], Map<string, readonly object[]>>();

export function memoizedSubset<T extends object>(rows: readonly T[], key: string, keep: (row: T) => boolean): readonly T[] {
  let byKey = subsets.get(rows);
  if (!byKey) subsets.set(rows, (byKey = new Map()));
  let subset = byKey.get(key) as readonly T[] | undefined;
  if (!subset) byKey.set(key, (subset = rows.filter(keep)));
  return subset;
}

export function findGlossaryConflicts<T extends GlossaryRendering>(source: string, target: string, approved: readonly T[], exceptions: readonly string[] = [], locale: string | null = null): T[] {
  const excused = new Set(exceptions);
  return mentionedTerms(source, approved).filter((entry) => entry.target.trim() && !carriesRendering(target, entry.target, entry, { locale }) && !excused.has(entry.term));
}

export function glossaryConflictMessage(conflict: GlossaryRendering): string {
  const alternatives = (conflict.variants ?? []).filter((variant) => variant.trim());
  return alternatives.length
    ? `This sentence mentions ${conflict.term} (${conflict.target}, or ${alternatives.join(", ")}). Your wording uses none of them.`
    : `This sentence mentions ${conflict.term} (${conflict.target}). Your wording does not use it.`;
}
