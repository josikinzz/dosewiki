import { NextResponse } from "next/server";
import { enforceRateLimit } from "@server/http/nextRateLimit";
import {
  PUBLIC_API_VERSION,
  applyPublicApiCors,
  getPublicApiCorsHeaders,
  getPublicApiResponseHeaders,
  publicApiError,
} from "@server/public-api/v1";
import { readPublicGlossaryData } from "@server/translation/publicGlossaryData";
import {
  hasGlossaryFilter,
  matchesGlossaryQuery,
  pageGlossaryQuery,
  parseGlossaryQuery,
  publishedGlossaryLanguages,
  supportedGlossaryLocales,
} from "@server/translation/publicGlossaryQuery";

export const runtime = "nodejs";

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: getPublicApiCorsHeaders() });
}

export async function GET(request: Request) {
  const rateLimited = await enforceRateLimit(request, "publicContentApiRead");
  if (rateLimited) return applyPublicApiCors(rateLimited);

  const params = new URL(request.url).searchParams;
  try {
    const entries = await readPublicGlossaryData();
    const languages = publishedGlossaryLanguages(entries);
    const parsed = parseGlossaryQuery(params, languages);
    if (!parsed.ok) {
      return NextResponse.json(
        {
          error: {
            code: parsed.code,
            message: parsed.message,
            ...(parsed.code === "unsupported_locale" ? { supported_locales: supportedGlossaryLocales(languages) } : {}),
          },
          meta: { api_version: PUBLIC_API_VERSION },
        },
        { status: 400, headers: getPublicApiResponseHeaders({ cache: false }) },
      );
    }
    const { query } = parsed;
    const inLocale = query.locale ? entries.filter((entry) => entry.locale === query.locale) : entries;
    const matched = inLocale.filter((entry) => matchesGlossaryQuery(entry, query));
    const { page, total, nextOffset } = pageGlossaryQuery(matched, query);
    return NextResponse.json(
      {
        data: page,
        meta: {
          api_version: PUBLIC_API_VERSION,
          ...(query.locale ? { locale: query.locale } : {}),
          languages,
          kinds: [...new Set(inLocale.map((entry) => entry.kind))].sort(),
          total,
          ...(hasGlossaryFilter(query)
            ? {
                returned: page.length,
                offset: query.offset,
                next_offset: nextOffset,
                filters: {
                  ...(query.term ? { term: query.term } : {}),
                  ...(query.q ? { q: query.q } : {}),
                  ...(query.kinds ? { kind: query.kinds } : {}),
                  ...(query.limit !== undefined ? { limit: query.limit } : {}),
                },
              }
            : {}),
          markdown: `https://dose.wiki/glossary.md${query.locale ? `?locale=${encodeURIComponent(query.locale)}` : ""}`,
          download: "https://dose.wiki/open-data/Glossary.json",
        },
      },
      { headers: getPublicApiResponseHeaders() },
    );
  } catch (error) {
    console.error("Failed to read DoseWiki public glossary:", error);
    return NextResponse.json(
      publicApiError("service_unavailable", "Glossary data is temporarily unavailable."),
      { status: 503, headers: getPublicApiResponseHeaders({ cache: false }) },
    );
  }
}
