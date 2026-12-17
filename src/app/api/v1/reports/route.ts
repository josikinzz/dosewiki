import { getPublicReports } from "@server/data/publicData";
import { enforceRateLimit } from "@server/http/nextRateLimit";
import { applyPublicApiCors } from "@server/public-api/v1";
import { projectPublicApiReportPreview } from "@server/public-api/content";
import {
  publicApiErrorResponse,
  publicApiListResponse,
  publicApiOptions,
  readPublicApiPage,
} from "@server/public-api/routeKit";

export const runtime = "nodejs";

export const OPTIONS = publicApiOptions;

export async function GET(request: Request) {
  const rateLimited = await enforceRateLimit(request, "publicContentApiRead");
  if (rateLimited) return applyPublicApiCors(rateLimited);
  const page = readPublicApiPage(request);
  if ("response" in page) return page.response;

  try {
    const reports = await getPublicReports();
    return publicApiListResponse(reports, page, projectPublicApiReportPreview);
  } catch (error) {
    console.error("Failed to read DoseWiki public API reports:", error);
    return publicApiErrorResponse(503, "service_unavailable", "Report data is temporarily unavailable.");
  }
}
