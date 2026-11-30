import names from "@/i18n/translationLocaleNames.json";
import {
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
  direction: code === "ar" ? ("rtl" as const) : ("ltr" as const),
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
  missing: 0,
  machine_suggestion: 1,
  legacy_unverified: 2,
  human_review: 3,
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
): T[] {
  return [...entries].sort((a, b) => {
    const rankA = kindRank(a.kind);
    const rankB = kindRank(b.kind);
    return (
      rankA.tier - rankB.tier ||
      REVIEW_PRIORITY[a.provenance] - REVIEW_PRIORITY[b.provenance] ||
      rankA.position - rankB.position ||
      a.term.localeCompare(b.term, "en")
    );
  });
}
export const GLOSSARY_INITIAL_ROWS = 40;
export type GlossaryDisplaySection<T> = {
  id: string;
  label: string;
  rows: T[];
};
export function glossaryDisplaySections<
  T extends Pick<PublicGlossaryEntry, "provenance" | "term" | "kind">,
>(entries: readonly T[], reference: boolean): GlossaryDisplaySection<T>[] {
  const sorted = sortByReviewPriority(entries);
  if (reference)
    return [...GLOSSARY_CATEGORIES, OTHER_CATEGORY].map((item) => ({
      id: item.id,
      label: item.label,
      rows: sorted.filter((entry) => categoryForKind(entry.kind).id === item.id),
    }));
  return [
    {
      id: "needs-review",
      label: msg("Needs a person"),
      rows: sorted.filter(needsHumanReview),
    },
    {
      id: "checked",
      label: msg("languageGlossary.status.human_review"),
      rows: sorted.filter((entry) => !needsHumanReview(entry)),
    },
  ];
}
export function initialGlossaryRows<
  T extends Pick<PublicGlossaryEntry, "provenance" | "term" | "kind">,
>(entries: readonly T[], reference: boolean, count = GLOSSARY_INITIAL_ROWS): T[] {
  return glossaryDisplaySections(entries, reference)
    .flatMap((section) => section.rows)
    .slice(0, count);
}
export type LanguageDestination = {
  code: string;
  name: string;
  nativeName: string;
  direction: "ltr" | "rtl";
  href: string;
  readiness: string;
};
