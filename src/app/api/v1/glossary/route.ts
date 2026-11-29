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

export const runtime = "nodejs";

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: getPublicApiCorsHeaders() });
}

export async function GET(request: Request) {
  const rateLimited = await enforceRateLimit(request, "publicContentApiRead");
  if (rateLimited) return applyPublicApiCors(rateLimited);

  const requested = new URL(request.url).searchParams.get("locale")?.trim() ?? "";
  try {
    const entries = await readPublicGlossaryData();
    const languages = [...new Set(entries.map((entry) => entry.locale))].sort();
    const locale = requested ? languages.find((code) => code.toLowerCase() === requested.toLowerCase()) : undefined;
    if (requested && !locale) {
      return NextResponse.json(
        {
          error: {
            code: "unsupported_locale",
            message: `No approved glossary is published for ${JSON.stringify(requested)}. Use one of: ${languages.join(", ")}.`,
            supported_locales: languages,
          },
          meta: { api_version: PUBLIC_API_VERSION },
        },
        { status: 400, headers: getPublicApiResponseHeaders({ cache: false }) },
      );
    }
    const data = locale ? entries.filter((entry) => entry.locale === locale) : entries;
    return NextResponse.json(
      {
        data,
        meta: {
          api_version: PUBLIC_API_VERSION,
          ...(locale ? { locale } : {}),
          languages,
          total: data.length,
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
