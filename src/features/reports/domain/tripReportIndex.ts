import type { SubstanceArticle } from "@/schema";
import type {
  ReportCardModel,
  ReportViewMode,
  TripReport,
} from "@/types/tripReport";
import { publicHref } from "@/utils/publicHref";
import { slugify } from "@/utils/slug";
import { tripDateSortValue } from "@/utils/tripReportDate";
import { formatMessage, msg, type Translate } from "@/i18n/messages";

export type ReportSortDirection = "asc" | "desc";
export type ReportSortKey = "alphabetical" | "count" | "date";

type ReportGroupKind = "substance" | "author" | "letter" | "mixed"

const COMBINATIONS_GROUP_NAME = msg("Combinations")
const OTHER_SUBSTANCES_GROUP_NAME = msg("Other substances")

export interface TripReportGroup<TReport> {
  name: string;
  anchor: string;
  kind: ReportGroupKind;
  reports: TReport[];
  reportCount?: number;
}

export interface SubstanceTripReportGroups<TReport> {
  allReports: TReport[];
  singleSubstanceReports: TReport[];
  combinationReports: TReport[];
}

export interface PreparedSubstanceTripReports<TReport> extends SubstanceTripReportGroups<TReport> {
  totalReports: number;
  hasMore: boolean;
  totalHidden: number;
}

export interface ReportBackTarget {
  href: string;
  label: string;
  substanceSlug?: string;
}

export interface SubstanceLookupRecord {
  name: string;
}

export function reportSubstanceHref(links: Record<string, string> | undefined, name: string) {
  const key = name.trim();
  return links && Object.prototype.hasOwnProperty.call(links, key) ? links[key] : undefined;
}

type ReportLike = Pick<
  ReportCardModel,
  "slug" | "title" | "featured" | "subject" | "substances"
> & { publishedAt?: string };

export function getSubstanceSearchNames(article: Pick<SubstanceArticle, "title" | "identification">): string[] {
  return uniqueTrimmed([
    article.title,
    article.identification?.common_name,
    ...(article.identification?.alternative_names ?? []),
  ]);
}

export function reportMatchesSubstance(
  report: Pick<TripReport, "substances">,
  article: Pick<SubstanceArticle, "title" | "identification">,
): boolean {
  const searchKeys = new Set(getSubstanceSearchNames(article).flatMap(getNameMatchKeys));

  return report.substances.some((substance) =>
    getNameMatchKeys(substance.name).some((key) => searchKeys.has(key)),
  );
}

export function groupTripReports<TReport extends ReportLike>(
  reports: TReport[],
  viewMode: ReportViewMode,
  sortDirection: ReportSortDirection,
  sortKey: ReportSortKey = "alphabetical",
): TripReportGroup<TReport>[] {
  const memberDirection = sortKey === "date" ? sortDirection : "asc";
  if (viewMode === "title") {
    return orderGroups(
      Object.entries(
        groupBy(reports, (report) => {
          const initial = report.title.trim().charAt(0).toUpperCase();
          return /^[A-Z]$/.test(initial) ? initial : "#";
        }),
      ).map(([name, groupReports]) => ({
        name,
        anchor: `letter-${slugify(name) || "other"}`,
        kind: "letter" as const,
        reports: sortWithinGroup(groupReports, sortKey, sortDirection),
      })),
      sortKey,
      sortDirection,
    );
  }

  if (viewMode === "author") {
    return orderGroups(
      Object.entries(groupBy(reports, (report) => report.subject.name)).map(([name, groupReports]) => ({
        name,
        anchor: `author-${slugify(name) || "unattributed"}`,
        kind: "author" as const,
        reports: sortWithinGroup(groupReports, sortKey, memberDirection),
      })),
      sortKey,
      sortDirection,
    );
  }

  const singleSubstanceReports = reports.filter((report) => report.substances.length === 1);
  const combinationReports = reports.filter((report) => report.substances.length > 1);
  const groups = orderGroups(
    Object.entries(groupBy(singleSubstanceReports, (report) => report.substances[0]?.name ?? ""))
      .filter(([name]) => name.length > 0)
      .map(([name, groupReports]) => ({
        name,
        anchor: `substance-${slugify(name)}`,
        kind: "substance" as const,
        reports: sortWithinGroup(groupReports, sortKey, memberDirection),
      })),
    sortKey,
    sortDirection,
  );

  if (combinationReports.length > 0) {
    groups.push({
      name: COMBINATIONS_GROUP_NAME,
      anchor: "substance-combinations",
      kind: "mixed",
      reports: sortWithinGroup(combinationReports, sortKey, memberDirection),
    });
  }

  return groups;
}

export function foldSparseGroups<TReport>(
  groups: readonly TripReportGroup<TReport>[],
  options: { name?: string; minGroupSize?: number; minFolded?: number } = {},
): TripReportGroup<TReport>[] {
  const name = options.name ?? OTHER_SUBSTANCES_GROUP_NAME;
  const minGroupSize = options.minGroupSize ?? 2;
  const minFolded = options.minFolded ?? 3;
  const foldable = groups.filter(
    (group) => group.kind === "substance" && group.reports.length < minGroupSize,
  );

  if (foldable.length < minFolded) {
    return [...groups];
  }

  const kept = groups.filter((group) => !foldable.includes(group));
  const folded: TripReportGroup<TReport> = {
    name,
    anchor: "substance-other",
    kind: "mixed",
    reports: foldable.flatMap((group) => group.reports),
  };
  const tailIndex = kept.findIndex((group) => group.kind === "mixed");

  return tailIndex === -1
    ? [...kept, folded]
    : [...kept.slice(0, tailIndex), folded, ...kept.slice(tailIndex)];
}

export function selectRecentlyAddedReports<TReport extends ReportLike>(
  reports: readonly TReport[],
  limit: number,
): TReport[] {
  return [...reports]
    .sort((left, right) => {
      const delta = publicationValue(right) - publicationValue(left);
      if (delta !== 0) {
        return delta;
      }
      const experience = reportDateValue(right) - reportDateValue(left);
      return experience !== 0 ? experience : left.title.localeCompare(right.title);
    })
    .slice(0, Math.max(limit, 0));
}

export function selectFeaturedReports<TReport extends ReportLike>(
  reports: readonly TReport[],
  limit: number,
): TReport[] {
  return [...reports]
    .filter((report) => report.featured)
    .sort((left, right) => {
      const delta = reportDateValue(right) - reportDateValue(left);
      return delta !== 0 ? delta : left.title.localeCompare(right.title);
    })
    .slice(0, Math.max(limit, 0));
}

function publicationValue<TReport extends ReportLike>(report: TReport): number {
  const parsed = report.publishedAt ? Date.parse(report.publishedAt) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : 0;
}

function sortWithinGroup<TReport extends ReportLike>(
  reports: readonly TReport[],
  sortKey: ReportSortKey,
  direction: ReportSortDirection,
): TReport[] {
  if (sortKey !== "date") {
    return sortByTitle(reports, direction);
  }

  return [...reports].sort(
    (left, right) =>
      compareDatedLast(tripDateSortValue(left.subject.trip_date), tripDateSortValue(right.subject.trip_date), direction) ||
      left.title.localeCompare(right.title),
  );
}

function compareDatedLast(left: number | null, right: number | null, direction: ReportSortDirection): number {
  if (left === right) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return direction === "asc" ? left - right : right - left;
}

function orderGroups<TReport extends ReportLike>(
  groups: TripReportGroup<TReport>[],
  sortKey: ReportSortKey,
  direction: ReportSortDirection,
): TripReportGroup<TReport>[] {
  const factor = direction === "asc" ? 1 : -1;

  if (sortKey === "alphabetical") {
    return groups.sort((left, right) => factor * left.name.localeCompare(right.name));
  }

  if (sortKey === "count") {
    return groups.sort((left, right) =>
      left.reports.length === right.reports.length
        ? left.name.localeCompare(right.name)
        : factor * (left.reports.length - right.reports.length),
    );
  }

  return groups
    .map((group) => {
      const dates = group.reports
        .map((report) => tripDateSortValue(report.subject.trip_date))
        .filter((value): value is number => value !== null);
      const rank = dates.length === 0 ? null : direction === "asc" ? Math.min(...dates) : Math.max(...dates);
      return { group, rank };
    })
    .sort((left, right) => compareDatedLast(left.rank, right.rank, direction) || left.group.name.localeCompare(right.group.name))
    .map((entry) => entry.group);
}

function reportDateValue<TReport extends Pick<ReportLike, "subject">>(report: TReport): number {
  return tripDateSortValue(report.subject.trip_date) ?? 0;
}

export function getSubstanceTripReportGroups<TReport extends Pick<TripReport, "featured" | "substances" | "title">>(
  reports: TReport[],
): SubstanceTripReportGroups<TReport> {
  const allReports = sortFeaturedFirst(reports);

  return {
    allReports,
    singleSubstanceReports: sortFeaturedFirst(allReports.filter((report) => report.substances.length === 1)),
    combinationReports: sortFeaturedFirst(allReports.filter((report) => report.substances.length > 1)),
  };
}

export function prepareSubstanceTripReports<TReport extends Pick<TripReport, "featured" | "substances" | "title">>(
  reports: TReport[],
  options: {
    collapsedLimit: number;
    minHiddenForCollapse?: number;
    article?: Pick<SubstanceArticle, "title" | "identification">;
  },
): PreparedSubstanceTripReports<TReport> {
  const matchedReports = options.article
    ? reports.filter((report) => reportMatchesSubstance(report, options.article!))
    : reports;
  const groups = getSubstanceTripReportGroups(matchedReports);
  const totalReports = groups.singleSubstanceReports.length + groups.combinationReports.length;
  const totalHidden = Math.max(0, totalReports - options.collapsedLimit);
  const minHiddenForCollapse = options.minHiddenForCollapse ?? 1;
  const hasMore = totalHidden >= minHiddenForCollapse;

  return {
    ...groups,
    totalReports,
    hasMore,
    totalHidden: hasMore ? totalHidden : 0,
  };
}

export function getReportBackTarget({
  substanceBySlug,
  fromSubstanceSlug,
  translate = formatMessage,
}: {
  substanceBySlug: Record<string, SubstanceLookupRecord> | Map<string, SubstanceLookupRecord>;
  fromSubstanceSlug?: string | null;
  translate?: Translate;
}): ReportBackTarget {
  const slug = fromSubstanceSlug?.trim();
  const lookup = substanceBySlug instanceof Map ? substanceBySlug : new Map(Object.entries(substanceBySlug));
  const substance = slug ? lookup.get(slug) : undefined;

  return slug && substance
    ? {
        href: publicHref.substance(slug),
        label: translate(msg("Back to {{substance}}"), { substance: substance.name }),
        substanceSlug: slug,
      }
    : { href: publicHref.reports(), label: translate(msg("Back to Reports")) };
}

/** True when naming the substance beside the title would only repeat it. */
export function isReportTitle(title: string, substanceName: string): boolean {
  return normalizeName(title) === normalizeName(substanceName);
}

export function splitReportParagraphs(content: string): string[] {
  return content
    .replace(/\r\n?/g, "\n")
    .split(/\n(?:[^\S\n]*\n)+/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

export function distinctiveReportTags(
  tags: readonly string[],
  shown: { authorName?: string; substances?: readonly Pick<TripReport["substances"][number], "name" | "roa">[] },
): string[] {
  const repeated = new Set(
    [shown.authorName, ...(shown.substances ?? []).flatMap((substance) => [substance.name, substance.roa])]
      .flatMap((value) => (value ? getNameMatchKeys(value) : [])),
  );
  return tags.filter((tag) => !getNameMatchKeys(tag).some((key) => repeated.has(key)));
}

function uniqueTrimmed(values: Array<string | null | undefined>): string[] {
  return Array.from(
    new Set(
      values
        .map((value) => value?.trim())
        .filter((value): value is string => Boolean(value)),
    ),
  );
}

function getNameMatchKeys(name: string): string[] {
  const normalized = normalizeName(name);
  return normalized ? [normalized, slugify(name)] : [];
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

function sortByTitle<TReport extends Pick<ReportLike, "title">>(
  reports: readonly TReport[],
  direction: ReportSortDirection,
): TReport[] {
  return [...reports].sort((a, b) =>
    direction === "asc" ? a.title.localeCompare(b.title) : b.title.localeCompare(a.title),
  );
}

function sortFeaturedFirst<TReport extends Pick<TripReport, "featured" | "title">>(reports: readonly TReport[]): TReport[] {
  return [...reports].sort((a, b) => {
    if (a.featured && !b.featured) return -1;
    if (!a.featured && b.featured) return 1;
    return a.title.localeCompare(b.title);
  });
}

function groupBy<TReport>(reports: readonly TReport[], getKey: (report: TReport) => string): Record<string, TReport[]> {
  const groups: Record<string, TReport[]> = {};

  for (const report of reports) {
    const key = getKey(report);
    groups[key] ??= [];
    groups[key].push(report);
  }

  return groups;
}
