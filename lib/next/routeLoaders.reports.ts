import "server-only";

import { cache } from "react";
import {
  getPublicReportBySlug,
  getPublicSubstances,
  type TripReportDetailRecord,
} from "@server/data/publicData";
import { getLocalizedPublicReportPage } from "@server/translation/localizedRecords";
import type { PageReviewState } from "@server/translation/pageReview";
import type { LiveLocale } from "@server/next/localeHostPolicy";
import { msg } from "../../src/i18n/messages";
import { translateMessage } from "../../src/i18n/serverMessages";
import { SITE_FLAVOR_CONFIG } from "../../src/config/siteFlavor";
import { listedSubstances, reportsIndexEmptyState, type PublicRouteEmptyState } from "./publicRouteOutcomes";
import { buildMetadataDescription, buildReportsIndexViewModel, type ReportsIndexViewModel } from "./publicRouteViewModels";
import {
  type NotFoundRouteResult,
  type OkRouteResult,
  type RouteMetadataSource,
  toRouteMetadata,
} from "./routeLoaderResults";
import { getReportBrowsePage } from "./reportBrowse";
import { buildReportSubstanceLinks } from "./reportSubstanceLinks";
import type { ReportBrowsePage } from "../../src/features/reports/domain/reportBrowsePage";
import type { ReportViewMode } from "../../src/types/tripReport";

export type ReportsIndexRouteResult = OkRouteResult<
  ReportsIndexViewModel["pageProps"] & {
    browsingPage: ReportBrowsePage;
    substanceLinks: Record<string, string>;
    emptyState?: PublicRouteEmptyState;
  }
>;

export const loadReportsIndexRoute = cache(async (locale: LiveLocale | null = null, view: ReportViewMode = "substance"): Promise<ReportsIndexRouteResult> => {
  const [browsingPage, substances] = await Promise.all([
    getReportBrowsePage({ view }, locale?.code ?? null),
    getPublicSubstances(),
  ]);
  const reports = browsingPage.groups.flatMap((group) => group.reports);
  const viewModel = buildReportsIndexViewModel({
    reportCount: browsingPage.total,
    reports,
  });

  return {
    kind: "ok",
    pageProps: {
      ...viewModel.pageProps,
      browsingPage,
      // The options cover the entire archive, including names in combinations.
      substanceLinks: buildReportSubstanceLinks(browsingPage.substanceOptions, listedSubstances(substances)),
      emptyState: browsingPage.total === 0 ? reportsIndexEmptyState : undefined,
    },
    metadata: toRouteMetadata(viewModel.metadata),
    canonicalRoute: { family: "reports" },
  };
});

export const REPORT_FALLBACK_METADATA: RouteMetadataSource = {
  title: "Experience report",
  description: `Browse experience reports from ${SITE_FLAVOR_CONFIG.name} contributors.`,
};

const REPORT_FALLBACK_DESCRIPTION = msg("Browse experience reports from {{siteName}} contributors.");

export type ReportRouteResult =
  | (OkRouteResult<{
      report: TripReportDetailRecord;
      substanceBySlug: Record<string, { name: string }>;
      substanceLinks: Record<string, string>;
    }> & { review?: PageReviewState })
  | NotFoundRouteResult;

export const loadReportRoute = cache(async (slug: string, locale: LiveLocale | null = null): Promise<ReportRouteResult> => {
  const [localized, english, substances] = await Promise.all([
    locale ? getLocalizedPublicReportPage(slug, locale.code) : null,
    locale ? null : getPublicReportBySlug(slug),
    getPublicSubstances(),
  ]);
  const report = locale ? localized?.record ?? null : english;

  if (!report) {
    return { kind: "not-found" };
  }

  return {
    kind: "ok",
    ...(localized ? { review: localized.review } : {}),
    pageProps: {
      report,
      // A direct-access article can still be the reader's verified ?from= origin.
      substanceBySlug: Object.fromEntries(substances.map(({ slug, title }) => [slug, { name: title }])),
      substanceLinks: buildReportSubstanceLinks(report.substances, listedSubstances(substances)),
    },
    metadata: {
      title: report.title,
      description: buildMetadataDescription(
        report.introduction ?? translateMessage(locale?.code ?? "en", REPORT_FALLBACK_DESCRIPTION, { siteName: SITE_FLAVOR_CONFIG.name }),
      ),
    },
    canonicalRoute: { family: "report", params: { slug } },
  };
});
