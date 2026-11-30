import "server-only";
import { readGlossaryReviewRows } from "./glossaryReview";
import { findGlossaryConflicts, memoizedSubset, mentionedTerms, type GlossaryMention } from "./glossaryConflicts";
import { GlossaryConflictError } from "./reviewStore";

export async function readGlossaryMentionIndex(locale: string): Promise<GlossaryMention[]> {
  const rows = await readGlossaryReviewRows(locale);
  return rows.map((row) => {
    const live = row.approved_details;
    return {
      term: row.term,
      target: row.approved_target ?? row.target,
      ...(live?.variants.length ? { variants: [...live.variants] } : {}),
      ...(live?.labelOnly ? { labelOnly: true } : {}),
      ...(live && live.matchCase !== "auto" ? { matchCase: live.matchCase } : {}),
      kind: row.kind,
      approved: row.approved_target !== null,
      revision: row.revision,
    };
  });
}

export function glossaryMentionsFor(source: string, index: readonly GlossaryMention[]): GlossaryMention[] {
  return mentionedTerms(source, index);
}

export async function assertCorrectionKeepsGlossary(locale: string, source: string, target: string, exceptions: readonly string[] = []): Promise<string[]> {
  return assertKeepsGlossaryIn(await readGlossaryMentionIndex(locale), source, target, exceptions, locale);
}

export function assertKeepsGlossaryIn(index: readonly GlossaryMention[], source: string, target: string, exceptions: readonly string[] = [], locale: string | null = null): string[] {
  const approved = memoizedSubset(index, "approved", (row) => row.approved);
  const conflicts = findGlossaryConflicts(source, target, approved, [], locale);
  const excused = new Set(exceptions);
  const remaining = conflicts.filter((row) => !excused.has(row.term));
  if (remaining.length) throw new GlossaryConflictError(remaining.map(({ term, target: rendering, variants }) => ({ term, target: rendering, ...(variants?.length ? { variants } : {}) })));
  return conflicts.map((row) => row.term);
}
