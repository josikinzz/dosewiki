import { enforceRateLimit } from "@server/http/nextRateLimit";
import { localeForHost } from "@server/next/localeHostPolicy";
import { PUBLIC_SITE } from "@server/next/publicSite";
import { applyPublicApiCors, getPublicApiCorsHeaders, getPublicApiResponseHeaders } from "@server/public-api/v1";
import { readPublicGlosses } from "@server/translation/publicGlossary";
import { readPublicGlossaryData } from "@server/translation/publicGlossaryData";
import {
  parseGlossaryQuery,
  publishedGlossaryLanguages,
  renderGlossaryIndexMarkdown,
  renderGlossaryLanguageMarkdown,
  renderGlossaryReferenceMarkdown,
} from "@server/translation/publicGlossaryQuery";

export const runtime = "nodejs";

function markdown(body: string, status = 200, cache = true): Response {
  const headers = getPublicApiResponseHeaders({ cache });
  headers.set("Content-Type", "text/markdown; charset=utf-8");
  headers.set("X-Robots-Tag", "noindex");
  return new Response(body, { status, headers });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: getPublicApiCorsHeaders() });
}

export async function GET(request: Request) {
  const rateLimited = await enforceRateLimit(request, "publicContentApiRead");
  if (rateLimited) return applyPublicApiCors(rateLimited);
  const siteUrl = PUBLIC_SITE.url.replace(/\/$/, "");
  const params = new URL(request.url).searchParams;
  try {
    const entries = await readPublicGlossaryData();
    const parsed = parseGlossaryQuery(params, publishedGlossaryLanguages(entries), {
      defaultLocale: localeForHost(request.headers.get("host"))?.code,
      allowEnglish: true,
    });
    if (!parsed.ok) return markdown(`# Glossary request not understood\n\n${parsed.message}\n\nSee ${siteUrl}/glossary.md for the list of languages.\n`, 400, false);
    const { query } = parsed;
    if (!query.locale) return markdown(renderGlossaryIndexMarkdown({ siteUrl, entries }));
    if (query.locale === "en") {
      return markdown(renderGlossaryReferenceMarkdown({ siteUrl, definitions: await readPublicGlosses(), query }));
    }
    return markdown(renderGlossaryLanguageMarkdown({
      locale: query.locale,
      siteUrl,
      entries: entries.filter((entry) => entry.locale === query.locale),
      query,
    }));
  } catch (error) {
    console.error("Failed to render the Markdown glossary:", error);
    return markdown("# Glossary temporarily unavailable\n\nThe glossary could not be read. Try again shortly.\n", 503, false);
  }
}
