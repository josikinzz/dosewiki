import { NextResponse } from "next/server";
import { getPublicSubstanceBySlug } from "@server/data/publicData";
import { enforceRateLimit } from "@server/http/nextRateLimit";
import { getCachedReagentDataForArticle } from "@server/reagentData";
import {
  PUBLIC_API_VERSION,
  applyPublicApiCors,
  getPublicApiCorsHeaders,
  getPublicApiResponseHeaders,
  projectPublicApiSubstanceDetail,
  publicApiError,
  publicApiSubstancePaths,
} from "@server/public-api/v1";
import {
  PUBLIC_API_SOURCE_LOCALE,
  parsePublicApiLocale,
  projectPublicApiTranslation,
  unsupportedLocaleError,
} from "@server/public-api/locales";
import { getPublicApiLocalizedSubstance } from "@server/public-api/translations";

export const runtime = "nodejs";
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: getPublicApiCorsHeaders() });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const rateLimited = await enforceRateLimit(request, "publicContentApiRead");
  if (rateLimited) return applyPublicApiCors(rateLimited);

  const { slug } = await params;
  if (!SLUG_RE.test(slug)) {
    return NextResponse.json(
      publicApiError("invalid_request", "slug is invalid."),
      { status: 400, headers: getPublicApiResponseHeaders({ cache: false }) },
    );
  }

  const requestedLocale = new URL(request.url).searchParams.get("locale");
  const parsedLocale = parsePublicApiLocale(requestedLocale);
  if (!parsedLocale.ok) {
    return NextResponse.json(
      unsupportedLocaleError(requestedLocale),
      { status: 400, headers: getPublicApiResponseHeaders({ cache: false }) },
    );
  }
  const { locale } = parsedLocale;

  try {
    const localized = locale.code === PUBLIC_API_SOURCE_LOCALE
      ? null
      : await getPublicApiLocalizedSubstance(slug, locale.code);
    const article = localized ? localized.record : await getPublicSubstanceBySlug(slug);
    if (!article) {
      return NextResponse.json(
        publicApiError("not_found", "Substance not found."),
        { status: 404, headers: getPublicApiResponseHeaders({ cache: false }) },
      );
    }

    const externalReagentData = await getCachedReagentDataForArticle(article, slug);

    const paths = publicApiSubstancePaths(slug);
    const data = projectPublicApiSubstanceDetail(article, { externalReagentData });

    return NextResponse.json(
      localized
        ? {
            data: { ...data, translation: projectPublicApiTranslation(locale, localized.review, paths.page, paths.api) },
            meta: { api_version: PUBLIC_API_VERSION, locale: locale.code },
          }
        : {
            data,
            meta: { api_version: PUBLIC_API_VERSION },
          },
      { headers: getPublicApiResponseHeaders() },
    );
  } catch (error) {
    console.error(`Failed to read DoseWiki public API substance ${slug}:`, error);
    return NextResponse.json(
      publicApiError("service_unavailable", "Substance data is temporarily unavailable."),
      { status: 503, headers: getPublicApiResponseHeaders({ cache: false }) },
    );
  }
}
