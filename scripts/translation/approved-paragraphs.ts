import { buildCoverageInventory } from "../../lib/translation/translationCoverage";
import { readReviewEntries } from "../../lib/translation/reviewStore";
import { resolvePageNarratives } from "../../lib/translation/narrativeIdentity";
import { narrativeOverlayApplies } from "../../lib/translation/reviewTypes";
import { TRANSLATION_RECORD_KINDS, translationJobSlug } from "../../lib/translation/liveTranslation";

export type CoverageInventory = Awaited<ReturnType<typeof buildCoverageInventory>>;
type RecordRef = { kind: CoverageInventory["records"][number]["kind"]; slug: string };
type Approval = NonNullable<Awaited<ReturnType<typeof readReviewEntries>>[number]["approved"]>;

const recordKey = (record: RecordRef) => translationJobSlug(record.kind, record.slug);

function recordOfContext(context: string): RecordRef | null {
  try {
    const value = JSON.parse(context) as { kind?: unknown; slug?: unknown };
    return (TRANSLATION_RECORD_KINDS as readonly unknown[]).includes(value.kind) && typeof value.slug === "string"
      ? { kind: value.kind as RecordRef["kind"], slug: value.slug }
      : null;
  } catch {
    return null;
  }
}

export async function approvedParagraphHashes(locale: string, inventory: CoverageInventory): Promise<Set<string>> {
  const byRecord = new Map<string, Map<string, Approval>>();
  for (const entry of await readReviewEntries(locale, "narrative")) {
    if (!entry.approved) continue;
    const record = recordOfContext(entry.approved.context);
    if (!record) continue;
    const approvals = byRecord.get(recordKey(record)) ?? new Map<string, Approval>();
    approvals.set(entry.sourceId, entry.approved);
    byRecord.set(recordKey(record), approvals);
  }
  const held = new Set<string>();
  for (const record of inventory.records) {
    const approvals = byRecord.get(recordKey(record));
    if (!approvals) continue;
    for (const resolved of resolvePageNarratives(record.kind, record.segments, approvals)) {
      if (resolved.approved && narrativeOverlayApplies(resolved.decision)) held.add(resolved.segment.hash);
    }
  }
  return held;
}
