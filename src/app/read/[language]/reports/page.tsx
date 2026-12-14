import { readerParams, type ReaderProps } from "../reader";
import { REPORTS_INDEX_DEFAULT_VIEW, reportsIndexViewPath } from "@/utils/indexViewRoutes";
import { getReportsIndexMetadata, ReportsIndexRoute } from "@/app/reports/_components/ReportsIndexRoute";

const ENGLISH_PATHNAME = reportsIndexViewPath(REPORTS_INDEX_DEFAULT_VIEW);

export async function generateMetadata({ params }: ReaderProps) {
  const { locale } = await readerParams(params);
  return getReportsIndexMetadata(ENGLISH_PATHNAME, {
    locale,
  });
}

export default async function LocalizedReportsPage({ params }: ReaderProps) {
  const { locale } = await readerParams(params);

  return (
    <ReportsIndexRoute initialView={REPORTS_INDEX_DEFAULT_VIEW} pathname={ENGLISH_PATHNAME} locale={locale} />
  );
}
