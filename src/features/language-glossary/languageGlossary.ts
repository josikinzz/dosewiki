import { localeDirection } from "@/i18n/localeDirection";
import names from "@/i18n/translationLocaleNames.json";
import {
  FREQUENCY_TERMS,
  GLOSSARY_CATEGORIES,
  OTHER_CATEGORY,
  categoryForKind,
} from "@/lib/glossary/glossaryCategories";
import { msg } from "@/i18n/messages";

const nativeNames: Record<keyof typeof names, string> = {
  "zh-Hans": "简体中文",
  nl: "Nederlands",
  ar: "العربية",
  cs: "Čeština",
  de: "Deutsch",
  es: "Español",
  fa: "فارسی",
  fr: "Français",
  hi: "हिन्दी",
  ja: "日本語",
  ko: "한국어",
  pl: "Polski",
  pt: "Português",
  ru: "Русский",
};
export const glossaryLanguages = Object.entries(names).map(([code, name]) => ({
  code,
  name,
  nativeName: nativeNames[code as keyof typeof names],
  direction: localeDirection(code),
}));
export function glossaryLanguage(code: string) {
  return glossaryLanguages.find((language) => language.code === code);
}
export function languageNames(codes: readonly string[] | undefined): string {
  return (codes ?? []).map((code) => glossaryLanguage(code)?.name ?? code).join(", ");
}
export type PublicGlossaryProvenance =
  | "human_review"
  | "machine_suggestion"
  | "legacy_unverified"
  | "missing";
export const PUBLIC_GLOSSARY_PROVENANCES: readonly PublicGlossaryProvenance[] =
  ["human_review", "machine_suggestion", "legacy_unverified", "missing"];
export type GlossaryExample = { english: string; target: string; href: string };
export type PublicGlossaryEntry = {
  term: string;
  kind: string;
  gloss: string | null;
  target: string | null;
  status: "draft" | "approved" | "missing";
  provenance: PublicGlossaryProvenance;
  example: GlossaryExample | null;
  version: string | null;
  variants: string[];
  usageNote: string | null;
  reference: string | null;
};
export type Rendering = {
  term: string;
  kind: string;
  target: string;
  status: "draft" | "approved";
  provenance?: Exclude<PublicGlossaryProvenance, "missing">;
  updated_at: number;
  review_revision?: number;
  variants?: readonly string[];
  usage_note?: string;
  reference?: string;
  label_only?: boolean;
};
export const MISSING_RENDERING_VERSION = JSON.stringify(["missing"]);
export function renderingVersion(row: Rendering): string {
  return JSON.stringify([
    row.updated_at,
    row.target,
    row.kind,
    row.status,
    row.review_revision ?? 0,
  ]);
}
const ENTRY_STATUSES: readonly PublicGlossaryEntry["status"][] = ["draft", "approved", "missing"];

export type PackedGlossaryEntry = [
  term: string,
  kind: number,
  gloss: string,
  target: string,
  state: number,
  version?: number | string | null,
  reviewRevision?: number,
  variants?: string[] | 0,
  usageNote?: string | 0,
  reference?: string,
];

function versionFor(
  entry: Pick<PublicGlossaryEntry, "target" | "kind" | "status">,
  updatedAt: number,
  reviewRevision: number,
): string {
  return JSON.stringify([updatedAt, entry.target ?? "", entry.kind, entry.status, reviewRevision]);
}

function parsedVersion(entry: PublicGlossaryEntry): [number, number] | null {
  try {
    const [updatedAt, , , , reviewRevision] = JSON.parse(entry.version ?? "") as unknown[];
    return typeof updatedAt === "number" &&
      typeof reviewRevision === "number" &&
      versionFor(entry, updatedAt, reviewRevision) === entry.version
      ? [updatedAt, reviewRevision]
      : null;
  } catch {
    return null;
  }
}

function packedVersion(entry: PublicGlossaryEntry): [number | string | null, number] {
  if (entry.version === MISSING_RENDERING_VERSION) return [null, 0];
  return parsedVersion(entry) ?? [entry.version ?? "", 0];
}

export type PackedGlossary = { kinds: string[]; rows: PackedGlossaryEntry[] };

export function packGlossary(entries: readonly PublicGlossaryEntry[]): PackedGlossary {
  const kinds = [...new Set(entries.map((entry) => entry.kind))];
  const index = new Map(kinds.map((kind, position) => [kind, position]));
  return { kinds, rows: entries.map((entry) => packGlossaryEntry(entry, index.get(entry.kind)!)) };
}

export function unpackGlossary({ kinds, rows }: PackedGlossary): PublicGlossaryEntry[] {
  return rows.map((row) => unpackGlossaryEntry(row, kinds));
}

function packGlossaryEntry(entry: PublicGlossaryEntry, kind: number): PackedGlossaryEntry {
  const state =
    ENTRY_STATUSES.indexOf(entry.status) * PUBLIC_GLOSSARY_PROVENANCES.length +
    PUBLIC_GLOSSARY_PROVENANCES.indexOf(entry.provenance);
  const packed: PackedGlossaryEntry = [
    entry.term,
    kind,
    entry.gloss ?? "",
    entry.target ?? "",
    state,
    ...packedVersion(entry),
    entry.variants.length ? entry.variants : 0,
    entry.usageNote ?? 0,
    entry.reference ?? "",
  ];
  while (packed.length > 6 && [0, ""].includes(packed[packed.length - 1] as never)) packed.pop();
  if (packed.length === 6 && packed[5] === null) packed.pop();
  return packed;
}

function unpackGlossaryEntry(packed: PackedGlossaryEntry, kinds: readonly string[]): PublicGlossaryEntry {
  const [term, kindIndex, gloss, target, state, version = null, reviewRevision = 0, variants, usageNote, reference] = packed;
  const entry: PublicGlossaryEntry = {
    term,
    kind: kinds[kindIndex],
    gloss: gloss || null,
    target: target || null,
    status: ENTRY_STATUSES[Math.floor(state / PUBLIC_GLOSSARY_PROVENANCES.length)],
    provenance: PUBLIC_GLOSSARY_PROVENANCES[state % PUBLIC_GLOSSARY_PROVENANCES.length],
    example: null,
    version: MISSING_RENDERING_VERSION,
    variants: variants ? [...variants] : [],
    usageNote: usageNote || null,
    reference: reference || null,
  };
  if (typeof version === "number") entry.version = versionFor(entry, version, reviewRevision);
  else if (typeof version === "string") entry.version = version || null;
  return entry;
}

export function glossarySearchText(
  entry: Pick<PublicGlossaryEntry, "term" | "target" | "variants">,
): string {
  return [entry.term, entry.target ?? "", ...entry.variants].join("\n");
}
export function projectGlossary(
  glosses: readonly { term: string; kind: string; gloss: string }[],
  rows: readonly Rendering[],
): PublicGlossaryEntry[] {
  const entries = new Map<string, PublicGlossaryEntry>();
  for (const row of glosses)
    entries.set(row.term, {
      term: row.term,
      kind: row.kind,
      gloss: row.gloss || null,
      target: null,
      status: "missing",
      provenance: "missing",
      example: null,
      version: MISSING_RENDERING_VERSION,
      variants: [],
      usageNote: null,
      reference: null,
    });
  for (const row of rows) {
    const approved = row.status === "approved" && Boolean(row.target);
    entries.set(row.term, {
      term: row.term,
      kind: row.kind,
      gloss: entries.get(row.term)?.gloss ?? null,
      target: row.target || null,
      status: row.status,
      provenance:
        row.status === "draft"
          ? "machine_suggestion"
          : (row.provenance ?? "legacy_unverified"),
      example: null,
      version: renderingVersion(row),
      variants: approved ? [...(row.variants ?? [])] : [],
      usageNote: approved ? row.usage_note?.trim() || null : null,
      reference: approved ? row.reference?.trim() || null : null,
    });
  }
  return [...entries.values()].sort((a, b) => a.term.localeCompare(b.term));
}
const REVIEW_PRIORITY: Record<PublicGlossaryProvenance, number> = {
  human_review: 0,
  legacy_unverified: 1,
  machine_suggestion: 2,
  missing: 3,
};
const REVIEW_TIERS: readonly (readonly string[])[] = [
  ["register", "enum:dose-tier", "enum:duration-stage", "enum:interaction-tier", "enum:risk-level", "enum:legal-status", "enum:evidence-level", "enum:carcinogenicity-level", "route", "frequency", "psychoactive-class"],
  ["effect-category", "effect-subcategory", "effect-name"],
  ["site-name", "index-name", "section-heading", "replication"],
  ["chemical-class", "chemical-class-alias", "reagent-name"],
];
const UNLISTED_KIND_TIER = 2;
const KIND_RANK = new Map(
  REVIEW_TIERS.flatMap((kinds, tier) => kinds.map((kind, position) => [kind, { tier, position }] as const)),
);
function kindRank(kind: string) {
  return KIND_RANK.get(kind) ?? { tier: UNLISTED_KIND_TIER, position: Number.MAX_SAFE_INTEGER };
}
export function needsHumanReview(entry: Pick<PublicGlossaryEntry, "provenance">): boolean {
  return entry.provenance !== "human_review";
}
export function sortByReviewPriority<T extends Pick<PublicGlossaryEntry, "provenance" | "term" | "kind">>(
  entries: readonly T[],
  contributors?: ReadonlyMap<string, number>,
): T[] {
  return [...entries].sort((a, b) => {
    const rankA = kindRank(a.kind);
    const rankB = kindRank(b.kind);
    return (
      REVIEW_PRIORITY[a.provenance] - REVIEW_PRIORITY[b.provenance] ||
      (contributors?.get(b.term) ?? 0) - (contributors?.get(a.term) ?? 0) ||
      rankA.tier - rankB.tier ||
      rankA.position - rankB.position ||
      a.term.localeCompare(b.term, "en")
    );
  });
}
export type GlossaryDisplaySection<T> = {
  id: string;
  label: string;
  rows: T[];
};
const FREQUENCY_ORDER: readonly string[] = FREQUENCY_TERMS;

// Rare to near universal is a scale, so it reads in order rather than A to Z.
function inFrequencyOrder<T extends Pick<PublicGlossaryEntry, "term" | "kind">>(rows: readonly T[]): T[] {
  const scale = rows
    .filter((row) => row.kind === "frequency")
    .sort((a, b) => FREQUENCY_ORDER.indexOf(a.term) - FREQUENCY_ORDER.indexOf(b.term));
  return [...rows.filter((row) => row.kind !== "frequency"), ...scale];
}

export function glossarySections<
  T extends Pick<PublicGlossaryEntry, "term" | "provenance" | "kind">,
>(sorted: readonly T[], reference: boolean): GlossaryDisplaySection<T>[] {
  if (reference)
    return [...GLOSSARY_CATEGORIES, OTHER_CATEGORY].map((item) => ({
      id: item.id,
      label: item.label,
      rows: inFrequencyOrder(sorted.filter((entry) => categoryForKind(entry.kind).id === item.id)),
    }));
  return [
    {
      id: "checked",
      label: msg("languageGlossary.status.human_review"),
      rows: sorted.filter((entry) => !needsHumanReview(entry)),
    },
    {
      id: "needs-review",
      label: msg("Needs a person"),
      rows: sorted.filter(needsHumanReview),
    },
  ];
}
export function glossaryTermAnchors(terms: readonly string[]): Map<string, string> {
  const anchors = new Map<string, string>();
  const used = new Set<string>();
  for (const term of [...new Set(terms)].sort()) {
    const slug = term
      .normalize("NFKD")
      .replace(/\p{M}+/gu, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "");
    const base = `term-${slug || "entry"}`;
    let anchor = base;
    for (let suffix = 2; used.has(anchor); suffix += 1) anchor = `${base}-${suffix}`;
    used.add(anchor);
    anchors.set(term, anchor);
  }
  return anchors;
}
export type LanguageDestination = {
  code: string;
  name: string;
  nativeName: string;
  direction: "ltr" | "rtl";
  href: string;
  readiness: string;
};
