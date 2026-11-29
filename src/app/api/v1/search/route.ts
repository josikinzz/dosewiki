import { NextResponse } from "next/server";
import { getPublicSearchSuggestions } from "@server/data/publicLibrary";
import { enforceRateLimit } from "@server/http/nextRateLimit";
import {
  PUBLIC_API_VERSION,
  applyPublicApiCors,
  getPublicApiCorsHeaders,
  getPublicApiResponseHeaders,
  publicApiError,
} from "@server/public-api/v1";
import {
  availableLanguages,
  localeApiUrl,
  localePageUrl,
  parsePublicApiLocale,
  unsupportedLocaleError,
} from "@server/public-api/locales";
import type { SearchSuggestion } from "@/data/builders/search";
import { publicHref } from "@/utils/publicHref";

export const runtime = "nodejs";

const MAX_QUERY_LENGTH = 120;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: getPublicApiCorsHeaders() });
}

function matchPath(match: SearchSuggestion): string {
  switch (match.type) {
    case "substance":
      return publicHref.substance(match.slug);
    case "category":
      return publicHref.category(match.slug);
    case "effect":
      return publicHref.effect(match.slug);
    case "report":
      return publicHref.report(match.slug);
    case "profile":
      return publicHref.contributor(match.slug);
    default:
      return publicHref.search();
  }
}

function matchApiPath(match: SearchSuggestion): string | null {
  return match.type === "substance" ? `/api/v1/substances/${match.slug}` : null;
}

export async function GET(request: Request) {
  const rateLimited = await enforceRateLimit(request, "publicSearchRead");
  if (rateLimited) return applyPublicApiCors(rateLimited);

  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim() ?? "";
  if (!query || query.length > MAX_QUERY_LENGTH) {
    return NextResponse.json(
      publicApiError("invalid_request", `q is required and must be at most ${MAX_QUERY_LENGTH} characters.`),
      { status: 400, headers: getPublicApiResponseHeaders({ cache: false }) },
    );
  }
  const limitParam = searchParams.get("limit");
  const limit = limitParam === null ? DEFAULT_LIMIT : /^\d+$/.test(limitParam) ? Number(limitParam) : NaN;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    return NextResponse.json(
      publicApiError("invalid_request", `limit must be an integer between 1 and ${MAX_LIMIT}.`),
      { status: 400, headers: getPublicApiResponseHeaders({ cache: false }) },
    );
  }
  const requestedLocale = searchParams.get("locale");
  const parsedLocale = parsePublicApiLocale(requestedLocale);
  if (!parsedLocale.ok) {
    return NextResponse.json(unsupportedLocaleError(requestedLocale), {
      status: 400,
      headers: getPublicApiResponseHeaders({ cache: false }),
    });
  }
  const { locale } = parsedLocale;

  try {
    const matches = await getPublicSearchSuggestions(query, limit, locale.code);
    return NextResponse.json(
      {
        data: matches.map((match) => {
          const path = matchPath(match);
          const apiPath = matchApiPath(match);
          return {
            type: match.type,
            slug: match.slug,
            label: match.label,
            aliases: match.aliases ?? [],
            ...(match.secondary ? { summary: match.secondary } : {}),
            url: localePageUrl(locale, path),
            api_url: apiPath ? localeApiUrl(locale, apiPath) : null,
            available_languages: availableLanguages(path, apiPath),
          };
        }),
        meta: { api_version: PUBLIC_API_VERSION, locale: locale.code, query },
      },
      { headers: getPublicApiResponseHeaders() },
    );
  } catch (error) {
    console.error("Failed to search DoseWiki public API:", error);
    return NextResponse.json(
      publicApiError("service_unavailable", "Search is temporarily unavailable."),
      { status: 503, headers: getPublicApiResponseHeaders({ cache: false }) },
    );
  }
}
