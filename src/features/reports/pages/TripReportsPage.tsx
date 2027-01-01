import { SmartLink } from "@/components/common/SmartLink";
import { t } from "@/i18n/server";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/PageHeader";
import { icons } from "@/utils/iconNames";
import { publicHref } from "@/utils/publicHref";
import type { PublicRouteEmptyState } from "@server/next/publicRouteOutcomes";
import { TripReportsExplorer } from "./TripReportsExplorer";
import {
  REPORTS_INDEX_DEFAULT_VIEW,
  type ReportsIndexView,
} from "@/utils/indexViewRoutes";
import type { ReportBrowsePage } from "../domain/reportBrowsePage";

interface TripReportsPageProps {
  browsingPage: ReportBrowsePage;
  substanceLinks: Record<string, string>;
  locale?: string;
  reportHrefPrefix?: string;
  emptyState?: PublicRouteEmptyState;
  initialView?: ReportsIndexView;
}

export function TripReportsPage({
  browsingPage,
  substanceLinks,
  locale,
  reportHrefPrefix,
  emptyState,
  initialView = REPORTS_INDEX_DEFAULT_VIEW,
}: TripReportsPageProps) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full px-4 pb-20 pt-6 focus:outline-none md:px-8"
    >
      <PageHeader
        title={t("Experience Reports")}
        icon={icons.fileSignature}
        description={t(
          "First-person accounts of psychoactive experiences, published as their authors wrote them. Each one is a single person's experience, not dosing guidance.",
        )}
        className="mx-auto mb-5 w-full max-w-4xl"
      />

      <TripReportsExplorer
        key={initialView}
        initialView={initialView}
        browsingPage={browsingPage}
        substanceLinks={substanceLinks}
        locale={locale}
        reportHrefPrefix={reportHrefPrefix}
        emptyState={emptyState}
      />

      <div className="mx-auto mt-14 w-full max-w-4xl">
        <div className="theme-horizontal-divider h-px" />
        <div
          className="mt-5 flex flex-wrap items-center justify-center gap-3"
          data-nosnippet
        >
          <Button variant="secondary" shape="pill" size="pill" asChild>
            <SmartLink href={publicHref.reportSubmission()}>
              <Icon icon="lucide:file-pen-line" size={16} />
              {t("Submit a report")}
            </SmartLink>
          </Button>
          <Button variant="ghost" shape="pill" size="quiet" asChild>
            <a href="#main-content">
              <Icon icon="lucide:arrow-up" size={16} />
              {t("Back to top")}
            </a>
          </Button>
        </div>
      </div>
    </main>
  );
}
