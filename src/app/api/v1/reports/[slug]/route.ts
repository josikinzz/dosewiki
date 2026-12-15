import { getPublicReportBySlug } from "@server/data/publicData";
import { enforceRateLimit } from "@server/http/nextRateLimit";
import { applyPublicApiCors } from "@server/public-api/v1";
import { getLocalizedPublicReportPage } from "@server/translation/localizedRecords";
import { projectPublicApiReportDetail, publicApiContentPaths } from "@server/public-api/content";
import {
  PUBLIC_API_SLUG_RE,
  isSourceLocale,
  publicApiDetailResponse,
  publicApiErrorResponse,
  publicApiOptions,
  readPublicApiLocale,
} from "@server/public-api/routeKit";

export const runtime = "nodejs";

export const OPTIONS = publicApiOptions;

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const rateLimited = await enforceRateLimit(request, "publicContentApiRead");
  if (rateLimited) return applyPublicApiCors(rateLimited);
  const { slug } = await params;
  if (!PUBLIC_API_SLUG_RE.test(slug)) return publicApiErrorResponse(400, "invalid_request", "slug is invalid.");
  const requested = readPublicApiLocale(request);
  if ("response" in requested) return requested.response;
  const { locale } = requested;

  try {
    const localized = isSourceLocale(locale) ? null : await getLocalizedPublicReportPage(slug, locale.code);
    const report = localized ? localized.record : await getPublicReportBySlug(slug);
    if (!report) return publicApiErrorResponse(404, "not_found", "Report not found.");
    return publicApiDetailResponse(
      projectPublicApiReportDetail(report, slug),
      localized ? { locale, review: localized.review, paths: publicApiContentPaths.report(slug) } : null,
    );
  } catch (error) {
    console.error(`Failed to read DoseWiki public API report ${slug}:`, error);
    return publicApiErrorResponse(503, "service_unavailable", "Report data is temporarily unavailable.");
  }
}
