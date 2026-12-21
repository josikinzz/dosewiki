import type { Reference } from "@/schema/substance/shared";
import {
  deterministicReferenceId,
  findEquivalentReference,
  normalizeDoi,
  normalizePmid,
} from "../../../lib/citations/referenceIdentity.mjs";
import {
  buildQuickAddReference,
  detectQuickAddReference,
  fetchPmidMetadataBatch,
  fetchReferenceMetadata,
  hasReferenceMetadataLookup,
  type QuickAddReferenceDetection,
  type ReferenceMetadata,
} from "./referenceIntake";

export type InlineCitationLink = {
  start: number;
  end: number;
  raw: string;
  value: string;
  detection: QuickAddReferenceDetection;
};

const BRACKETED_TOKEN = /\[([^[\]\n]{1,2048})\]/g;
const HTTP_URL = /^https?:\/\/\S+$/i;
const DOI_LABEL = /^doi\s*:\s*\S+$/i;
const PMID_LABEL = /^pmid\s*:\s*\d{5,10}$/i;
const BARE_DOI = /^10\.\d{4,9}\/\S+$/;

function isHttpUrl(value: string): boolean {
  if (!HTTP_URL.test(value)) return false;
  try {
    const parsed = new URL(value);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname.includes(".");
  } catch {
    return false;
  }
}

function urlDetection(url: string): QuickAddReferenceDetection {
  return {
    kind: "url",
    label: "Webpage · URL detected",
    type: "webpage",
    sourceType: "unknown",
    url,
    id: deterministicReferenceId({ url }),
  };
}

function detectInlineToken(value: string): QuickAddReferenceDetection | null {
  if (isHttpUrl(value)) {
    if (normalizeDoi(value) || normalizePmid(value)) {
      const detection = detectQuickAddReference(value);
      if (detection && (detection.kind === "doi" || detection.kind === "pmid")) return detection;
    }
    return urlDetection(value);
  }
  if (DOI_LABEL.test(value) || BARE_DOI.test(value)) {
    const detection = detectQuickAddReference(value);
    return detection?.kind === "doi" ? detection : null;
  }
  if (PMID_LABEL.test(value)) {
    const detection = detectQuickAddReference(value);
    return detection?.kind === "pmid" ? detection : null;
  }
  return null;
}

export function findInlineCitationLinks(text: string): InlineCitationLink[] {
  if (!text.includes("[")) return [];
  const links: InlineCitationLink[] = [];
  for (const match of text.matchAll(BRACKETED_TOKEN)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (text[end] === "(" || text[start - 1] === "!") continue;
    const value = match[1].trim();
    const detection = detectInlineToken(value);
    if (!detection) continue;
    links.push({ start, end, raw: match[0], value, detection });
  }
  return links;
}

export type ResolveInlineCitationLinksInput = {
  text: string;
  references: readonly Reference[];
  addReference: (reference: Reference) => string;
  fetchMetadata?: (detection: QuickAddReferenceDetection) => Promise<ReferenceMetadata | null>;
  concurrency?: number;
};

export type ResolveInlineCitationLinksResult = {
  text: string;
  addedCount: number;
  reusedCount: number;
  failedLookups: string[];
  replacedCount: number;
};

function fallbackTitle(link: InlineCitationLink): string {
  const { detection } = link;
  if (detection.title?.trim()) return detection.title.trim();
  if (detection.kind === "doi" && detection.doi) return `doi:${detection.doi}`;
  if (detection.kind === "pmid" && detection.pmid) return `PMID ${detection.pmid}`;
  return detection.url ?? link.value;
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  run: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await run(items[index]);
    }
  };
  const workers = Math.max(1, Math.min(Math.floor(limit) || 1, items.length));
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}

type LookupOutcome = { metadata: ReferenceMetadata | null; failed: boolean };

export async function resolveInlineCitationLinks({
  text,
  references,
  addReference,
  fetchMetadata = fetchReferenceMetadata,
  concurrency = 6,
}: ResolveInlineCitationLinksInput): Promise<ResolveInlineCitationLinksResult> {
  const links = findInlineCitationLinks(text);
  if (links.length === 0) {
    return { text, addedCount: 0, reusedCount: 0, failedLookups: [], replacedCount: 0 };
  }

  const groups = new Map<string, InlineCitationLink>();
  for (const link of links) {
    if (!groups.has(link.detection.id)) groups.set(link.detection.id, link);
  }

  const idByGroup = new Map<string, string>();
  const known: Reference[] = [...references];
  const pending: InlineCitationLink[] = [];
  let reusedCount = 0;
  for (const [groupId, link] of groups) {
    const probe = buildQuickAddReference({ detection: link.detection, title: "" });
    const existing = findEquivalentReference(known, probe);
    if (existing?.id) {
      idByGroup.set(groupId, existing.id);
      reusedCount += 1;
    } else {
      pending.push(link);
    }
  }

  const useBatchPubMed = fetchMetadata === fetchReferenceMetadata;
  const pmidBatchIds = useBatchPubMed
    ? pending.flatMap((link) => (link.detection.kind === "pmid" && link.detection.pmid ? [link.detection.pmid] : []))
    : [];
  let batchedPubMed: Map<string, ReferenceMetadata | null> | null = null;
  const pubMedBatchTask = pmidBatchIds.length > 1
    ? fetchPmidMetadataBatch(pmidBatchIds)
      .then((map) => { batchedPubMed = map; })
      .catch(() => { batchedPubMed = new Map(); })
    : Promise.resolve();

  const nonBatchedTask = mapWithConcurrency<InlineCitationLink, LookupOutcome>(pending, concurrency, async (link) => {
    if (!hasReferenceMetadataLookup(link.detection)) return { metadata: null, failed: false };
    if (pmidBatchIds.length > 1 && link.detection.kind === "pmid" && link.detection.pmid) {
      await pubMedBatchTask;
      const metadata = batchedPubMed?.get(link.detection.pmid) ?? null;
      return metadata ? { metadata, failed: false } : { metadata: null, failed: true };
    }
    try {
      return { metadata: await fetchMetadata(link.detection), failed: false };
    } catch {
      return { metadata: null, failed: true };
    }
  });

  const [, outcomes] = await Promise.all([pubMedBatchTask, nonBatchedTask]);

  const failedLookups: string[] = [];
  let addedCount = 0;
  pending.forEach((link, index) => {
    const { metadata, failed } = outcomes[index];
    if (failed) failedLookups.push(link.value);
    const { title: metadataTitle, ...fields } = metadata ?? { title: "" };
    const reference = buildQuickAddReference({
      ...fields,
      detection: link.detection,
      title: metadataTitle.trim() || fallbackTitle(link),
    });
    const existing = findEquivalentReference(known, reference);
    if (existing?.id) {
      idByGroup.set(link.detection.id, existing.id);
      reusedCount += 1;
      return;
    }
    const id = addReference(reference) || reference.id;
    known.push({ ...reference, id });
    idByGroup.set(link.detection.id, id);
    if (id === reference.id) addedCount += 1;
    else reusedCount += 1;
  });

  let output = "";
  let cursor = 0;
  for (const link of links) {
    output += `${text.slice(cursor, link.start)}[cite:${idByGroup.get(link.detection.id)}]`;
    cursor = link.end;
  }
  output += text.slice(cursor);

  return { text: output, addedCount, reusedCount, failedLookups, replacedCount: links.length };
}
