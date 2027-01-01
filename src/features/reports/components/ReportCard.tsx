import { memo } from "react";

import type { ReportCardModel } from "@/types/tripReport";
import {
  TripReportCard,
  type TripReportCardSurfaceTone,
} from "./TripReportCard";

interface ReportCardProps {
  report: ReportCardModel;
  href?: string;
  onClick?: () => void;
  surfaceTone?: TripReportCardSurfaceTone;
  showAuthor?: boolean;
}

export const ReportCard = memo(function ReportCard({
  report,
  href,
  onClick,
  surfaceTone,
  showAuthor,
}: ReportCardProps) {
  return (
    <TripReportCard
      report={report}
      href={href}
      onClick={onClick}
      surfaceTone={surfaceTone}
      showAuthor={showAuthor}
    />
  );
});
