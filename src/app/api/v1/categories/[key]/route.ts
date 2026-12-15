import { NextResponse } from "next/server";
import { enforceRateLimit } from "@server/http/nextRateLimit";
import { getPublicCategoryDetail } from "@server/data/publicLibrary";
import { PUBLIC_API_VERSION, applyPublicApiCors, getPublicApiResponseHeaders } from "@server/public-api/v1";
import { projectPublicApiCategoryDetail } from "@server/public-api/content";
import {
  PUBLIC_API_SLUG_RE,
  isSourceLocale,
  publicApiErrorResponse,
  publicApiOptions,
  readPublicApiLocale,
} from "@server/public-api/routeKit";
import { translateMessage } from "@/i18n/serverMessages";

export const runtime = "nodejs";

export const OPTIONS = publicApiOptions;

export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const rateLimited = await enforceRateLimit(request, "publicContentApiRead");
  if (rateLimited) return applyPublicApiCors(rateLimited);
  const { key } = await params;
  if (!PUBLIC_API_SLUG_RE.test(key)) return publicApiErrorResponse(400, "invalid_request", "key is invalid.");
  const requested = readPublicApiLocale(request);
  if ("response" in requested) return requested.response;
  const { locale } = requested;

  try {
    const detail = await getPublicCategoryDetail(key);
    if (!detail) return publicApiErrorResponse(404, "not_found", "Category not found.");
    // Category and group names are interface strings, so a locale translates
    // them from the UI catalog; there is no record translation to report.
    const data = projectPublicApiCategoryDetail(detail, (text) => translateMessage(locale.code, text));
    return NextResponse.json(
      {
        data,
        meta: isSourceLocale(locale)
          ? { api_version: PUBLIC_API_VERSION }
          : { api_version: PUBLIC_API_VERSION, locale: locale.code },
      },
      { headers: getPublicApiResponseHeaders() },
    );
  } catch (error) {
    console.error(`Failed to read DoseWiki public API category ${key}:`, error);
    return publicApiErrorResponse(503, "service_unavailable", "Category data is temporarily unavailable.");
  }
}
