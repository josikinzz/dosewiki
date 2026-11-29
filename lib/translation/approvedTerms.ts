import type { SegmentGlossaryTerms, SegmentStamper } from "./segmentStamp";
import type { ApprovedGlossaryTerms } from "./reviewTypes";

export type TermContext = { stamper: SegmentStamper; glossary: Readonly<Record<string, string>> };

export type TermMove = { term: string; before: string | null; after: string | null; beforeRecorded: boolean };

export function approvedTermsFor(context: TermContext, source: string): ApprovedGlossaryTerms {
  const { terms } = context.stamper.stamp(source);
  return Object.fromEntries(Object.entries(terms).map(([term, digest]) => [term, { digest, target: context.glossary[term] ?? "" }]));
}

export function recordedTerms(recorded: ApprovedGlossaryTerms | undefined, fallback: SegmentGlossaryTerms | null | undefined): ApprovedGlossaryTerms | null {
  if (recorded) return recorded;
  if (!fallback) return null;
  return Object.fromEntries(Object.entries(fallback).map(([term, digest]) => [term, { digest, target: "" }]));
}

export function movedTerms(recorded: ApprovedGlossaryTerms | null, context: TermContext, source: string): TermMove[] {
  if (!recorded) return [];
  const current = context.stamper.stamp(source).terms;
  const terms = [...new Set([...Object.keys(recorded), ...Object.keys(current)])].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return terms.flatMap((term) => {
    const before = recorded[term];
    const after = current[term];
    if (before?.digest === after) return [];
    return [{
      term,
      before: before ? before.target || null : null,
      after: after ? context.glossary[term] ?? null : null,
      beforeRecorded: !before || before.target !== "",
    }];
  });
}
