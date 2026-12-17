import type { Reference } from "@/schema/substance/shared";
import {
  deterministicReferenceId,
  normalizeDoi,
  normalizeIsbn,
  normalizePmid,
} from "../../../lib/citations/referenceIdentity.mjs";
import { titleTokenOverlap } from "../../../lib/citations/referenceIdentityVerification.mjs";

export type QuickAddReferenceKind = "doi" | "pmid" | "isbn" | "url" | "title";

export type QuickAddReferenceDetection = {
  kind: QuickAddReferenceKind;
  label: string;
  type: Reference["type"];
  sourceType: Reference["sourceType"];
  doi?: string;
  pmid?: string;
  isbn?: string;
  url?: string;
  title?: string;
  titleWarning?: string;
  id: string;
};

const TITLE_MATCH_THRESHOLD = 0.8;
const DOI_ATTEMPT = /^(?:doi:|https?:\/\/(?:dx\.)?doi\.org\/|10\.\d+\/)/i;
const PMID_ATTEMPT = /^(?:pmid|pubmed(?:\s+id)?)\s*:?\s*\d/i;

type LookedUpTitles = { source: "DOI" | "PubMed"; titles: string[] };

const lookedUpTitles = new Map<string, LookedUpTitles>();

function lookupKey(kind: QuickAddReferenceKind, identifier: string | undefined): string {
  return identifier ? `${kind}:${identifier}` : "";
}

export function quickAddTitleWarning(
  detection: Pick<QuickAddReferenceDetection, "kind" | "doi" | "pmid">,
  title: string,
): string | null {
  const typedTitle = title.trim();
  const lookup = lookedUpTitles.get(lookupKey(detection.kind, detection.doi ?? detection.pmid));
  if (!typedTitle || !lookup || lookup.titles.length === 0) return null;
  const best = Math.max(...lookup.titles.map((candidate) => titleTokenOverlap(typedTitle, candidate)));
  return best >= TITLE_MATCH_THRESHOLD ? null : `Title differs from the ${lookup.source} record: "${lookup.titles[0]}"`;
}

function withTitleWarning(detection: QuickAddReferenceDetection, title: string): QuickAddReferenceDetection {
  const titleWarning = quickAddTitleWarning(detection, title);
  return titleWarning ? { ...detection, titleWarning, label: `${detection.label} · ${titleWarning}` } : detection;
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function detectQuickAddReference(value: string, title = ""): QuickAddReferenceDetection | null {
  const input = value.trim();
  if (!input) return null;

  const doi = normalizeDoi(input);
  if (doi) {
    return withTitleWarning({
      kind: "doi",
      label: "Journal article · DOI detected",
      type: "journal_article",
      sourceType: "primary_literature",
      doi,
      url: `https://doi.org/${doi}`,
      id: deterministicReferenceId({ doi }),
    }, title);
  }
  if (DOI_ATTEMPT.test(input)) return null;

  const pmid = normalizePmid(input);
  if (pmid) {
    return withTitleWarning({
      kind: "pmid",
      label: "Journal article · PMID detected",
      type: "journal_article",
      sourceType: "medical_database",
      pmid,
      url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}`,
      id: deterministicReferenceId({ pmid }),
    }, title);
  }
  if (PMID_ATTEMPT.test(input)) return null;

  const isbn = normalizeIsbn(input);
  if (isbn) {
    return {
      kind: "isbn",
      label: "Book · ISBN detected",
      type: "book",
      sourceType: "book",
      isbn,
      id: deterministicReferenceId({ isbn }),
    };
  }

  if (isHttpUrl(input)) {
    return {
      kind: "url",
      label: "Webpage · URL detected",
      type: "webpage",
      sourceType: "unknown",
      url: input,
      id: deterministicReferenceId({ url: input }),
    };
  }

  const fallbackTitle = title.trim() || input;
  return {
    kind: "title",
    label: "Webpage · title detected",
    type: "webpage",
    sourceType: "unknown",
    title: fallbackTitle,
    id: deterministicReferenceId({ title: fallbackTitle }),
  };
}

export function createEmptyReference(): Reference {
  return {
    id: "",
    type: "unknown",
    title: "",
    authors: [],
    year: null,
    date: null,
    containerTitle: null,
    siteName: null,
    publisher: null,
    volume: null,
    issue: null,
    pages: null,
    articleNumber: null,
    doi: null,
    pmid: null,
    isbn: null,
    url: null,
    accessedAt: null,
    sourceType: "unknown",
    quality: "fallback",
    apaText: null,
  };
}

export type ReferenceMetadata = Pick<Reference, "title" | "authors" | "year" | "url"> &
  Partial<Pick<
    Reference,
    | "date"
    | "containerTitle"
    | "publisher"
    | "siteName"
    | "volume"
    | "issue"
    | "pages"
    | "articleNumber"
    | "doi"
    | "pmid"
  >>;

export type QuickAddReferenceInput = Partial<Omit<ReferenceMetadata, "title">> & {
  detection: QuickAddReferenceDetection;
  title: string;
};

function present(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

export function buildQuickAddReference({
  detection,
  title,
  authors = [],
  year = null,
  url = null,
  date = null,
  containerTitle = null,
  publisher = null,
  siteName = null,
  volume = null,
  issue = null,
  pages = null,
  articleNumber = null,
  doi = null,
  pmid = null,
}: QuickAddReferenceInput): Reference {
  return {
    ...createEmptyReference(),
    id: detection.id,
    type: detection.type,
    title,
    authors: authors.map((author) => author.trim()).filter(Boolean),
    year: typeof year === "string" ? present(year) : year,
    date: present(date),
    containerTitle: present(containerTitle),
    publisher: present(publisher),
    siteName: present(siteName),
    volume: present(volume),
    issue: present(issue),
    pages: present(pages),
    articleNumber: present(articleNumber),
    url: present(url) || detection.url || null,
    doi: detection.doi ?? (normalizeDoi(doi) || null),
    pmid: detection.pmid ?? (normalizePmid(pmid) || null),
    isbn: detection.isbn ?? null,
    sourceType: detection.sourceType,
    supportStatus: "needs_review",
  };
}

function rememberLookedUpTitles(kind: QuickAddReferenceKind, identifier: string, source: LookedUpTitles["source"], titles: unknown[]) {
  const clean = titles.filter((title): title is string => typeof title === "string" && title.trim().length > 0);
  lookedUpTitles.set(lookupKey(kind, identifier), { source, titles: clean });
}

function firstText(...values: unknown[]): string | null {
  for (const value of values) {
    const candidate = Array.isArray(value) ? value[0] : value;
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    if (typeof candidate === "number") return String(candidate);
  }
  return null;
}

function crossrefDate(parts: number[] | undefined): string | null {
  const [year, month, day] = parts ?? [];
  if (!year) return null;
  const pad = (value: number) => String(value).padStart(2, "0");
  if (!month) return String(year);
  if (!day) return `${year}-${pad(month)}`;
  return `${year}-${pad(month)}-${pad(day)}`;
}

type CrossrefDateParts = { "date-parts"?: number[][] };

async function fetchDoiMetadata(doi: string): Promise<ReferenceMetadata> {
  const response = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`);
  if (!response.ok) throw new Error("Crossref metadata request failed");
  const message = (await response.json()).message as {
    title?: string[];
    "original-title"?: string[];
    author?: Array<{ given?: string; family?: string; name?: string }>;
    issued?: CrossrefDateParts;
    published?: CrossrefDateParts;
    "published-print"?: CrossrefDateParts;
    "published-online"?: CrossrefDateParts;
    "container-title"?: string[];
    "short-container-title"?: string[];
    publisher?: string;
    volume?: string;
    issue?: string;
    page?: string;
    "article-number"?: string;
    URL?: string;
  };
  const dateParts = [message.issued, message.published, message["published-print"], message["published-online"]]
    .map((entry) => entry?.["date-parts"]?.[0])
    .find((parts) => typeof parts?.[0] === "number");
  const year = dateParts?.[0];
  rememberLookedUpTitles("doi", doi, "DOI", [...(message.title ?? []), ...(message["original-title"] ?? [])]);

  return {
    title: message.title?.[0] ?? "",
    authors: (message.author ?? [])
      .map((author) => author.name ?? [author.given, author.family].filter(Boolean).join(" "))
      .filter(Boolean),
    year: year ? String(year) : null,
    date: crossrefDate(dateParts),
    containerTitle: firstText(message["container-title"], message["short-container-title"]),
    publisher: firstText(message.publisher),
    volume: firstText(message.volume),
    issue: firstText(message.issue),
    pages: firstText(message.page),
    articleNumber: firstText(message["article-number"]),
    doi,
    url: message.URL ?? `https://doi.org/${doi}`,
  };
}

async function fetchPmidMetadata(pmid: string): Promise<ReferenceMetadata> {
  const query = new URLSearchParams({ db: "pubmed", id: pmid, retmode: "json" });
  const response = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?${query}`);
  if (!response.ok) throw new Error("PubMed metadata request failed");
  const result = (await response.json()).result?.[pmid] as {
    title?: string;
    vernaculartitle?: string;
    booktitle?: string;
    error?: string;
    authors?: Array<{ name?: string; authtype?: string }>;
    pubdate?: string;
    fulljournalname?: string;
    source?: string;
    publishername?: string;
    volume?: string;
    issue?: string;
    pages?: string;
    articleids?: Array<{ idtype?: string; value?: string }>;
  } | undefined;
  if (!result || result.error) throw new Error("PubMed metadata was unavailable");
  rememberLookedUpTitles("pmid", pmid, "PubMed", [result.title, result.vernaculartitle, result.booktitle]);

  return {
    title: result.title ?? "",
    authors: (result.authors ?? [])
      .filter((author) => !author.authtype || author.authtype === "Author")
      .map((author) => author.name ?? "")
      .filter(Boolean),
    year: result.pubdate?.match(/\b(\d{4})\b/)?.[1] ?? null,
    containerTitle: firstText(result.fulljournalname, result.source),
    publisher: firstText(result.publishername),
    volume: firstText(result.volume),
    issue: firstText(result.issue),
    pages: firstText(result.pages),
    doi: firstText(result.articleids?.find((entry) => entry.idtype === "doi")?.value),
    pmid,
    url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}`,
  };
}

export function hasReferenceMetadataLookup(detection: QuickAddReferenceDetection): boolean {
  return (
    (detection.kind === "doi" && Boolean(detection.doi)) ||
    (detection.kind === "pmid" && Boolean(detection.pmid))
  );
}

export async function fetchReferenceMetadata(
  detection: QuickAddReferenceDetection,
): Promise<ReferenceMetadata | null> {
  if (detection.kind === "doi" && detection.doi) return fetchDoiMetadata(detection.doi);
  if (detection.kind === "pmid" && detection.pmid) return fetchPmidMetadata(detection.pmid);
  return null;
}
