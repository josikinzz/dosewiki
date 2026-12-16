import rawEntries from "../../../content/feedback/public-log.json";

export type PublicFeedbackScope = "article" | "site";

export type PublicFeedbackCategory =
  | "safety"
  | "accuracy"
  | "legality"
  | "missing"
  | "sources"
  | "taxonomy"
  | "feature"
  | "scope"
  | "ui";

export type PublicFeedbackOutcome =
  | "fixed"
  | "partially-fixed"
  | "verified"
  | "planned"
  | "out-of-scope";

export interface PublicFeedbackEntry {
  id: string;
  scope: PublicFeedbackScope;
  substanceSlug?: string;
  substanceTitle?: string;
  category: PublicFeedbackCategory;
  outcome: PublicFeedbackOutcome;
  reportedMonth: string;
  updatedDate: string;
  readerNote: string;
  whatWeDid: string;
}

const ENTRIES: readonly PublicFeedbackEntry[] = Object.freeze(
  (rawEntries as PublicFeedbackEntry[])
    .slice()
    .sort((a, b) => b.updatedDate.localeCompare(a.updatedDate)),
);

const BY_SUBSTANCE = new Map<string, PublicFeedbackEntry[]>();
for (const entry of ENTRIES) {
  if (!entry.substanceSlug) continue;
  const key = entry.substanceSlug.toLowerCase();
  const list = BY_SUBSTANCE.get(key) ?? [];
  list.push(entry);
  BY_SUBSTANCE.set(key, list);
}

export function getPublicFeedbackEntries(): readonly PublicFeedbackEntry[] {
  return ENTRIES;
}

export function getPublicFeedbackForSubstance(
  slug: string,
): readonly PublicFeedbackEntry[] {
  return BY_SUBSTANCE.get(slug.trim().toLowerCase()) ?? [];
}

export function getPublicFeedbackCountForSubstance(slug: string): number {
  return BY_SUBSTANCE.get(slug.trim().toLowerCase())?.length ?? 0;
}

export function getPublicFeedbackSummaryCounts(
  entries: readonly PublicFeedbackEntry[] = ENTRIES,
) {
  let fixed = 0;
  let verified = 0;
  let planned = 0;
  let outOfScope = 0;

  for (const entry of entries) {
    if (entry.outcome === "fixed" || entry.outcome === "partially-fixed") {
      fixed += 1;
    } else if (entry.outcome === "verified") {
      verified += 1;
    } else if (entry.outcome === "planned") {
      planned += 1;
    } else if (entry.outcome === "out-of-scope") {
      outOfScope += 1;
    }
  }

  return {
    total: entries.length,
    fixed,
    verified,
    planned,
    outOfScope,
  };
}
