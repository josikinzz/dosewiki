import { LOCALE_REGISTRY, isLocaleCode } from "../../src/i18n/localeRegistry.mjs";

export const AGENT_MARKDOWN_CDN_CACHE_CONTROL = "s-maxage=3600, stale-while-revalidate";

// Base URL of the edition serving this locale: the English site, a host
// mirror (https://zh.dose.wiki), or a reader edition (https://dose.wiki/read/ar).
export function editionBase(localeCode: string, siteUrl: string): string {
  if (localeCode === "en" || !isLocaleCode(localeCode)) return siteUrl;
  const entry = LOCALE_REGISTRY[localeCode];
  if (entry.publicHost) return `https://${entry.publicHost}`;
  return `${siteUrl}${entry.pathPrefix}`;
}

export function contentLanguageFor(localeCode: string): string {
  return isLocaleCode(localeCode) ? LOCALE_REGISTRY[localeCode].htmlLanguage : "en";
}

export function agentMarkdownHeaders(input: { canonical: string; locale: string }): Headers {
  return new Headers({
    "Content-Type": "text/markdown; charset=utf-8",
    "Content-Language": contentLanguageFor(input.locale),
    "X-Robots-Tag": "noindex",
    "X-Content-Type-Options": "nosniff",
    Link: `<${input.canonical}>; rel="canonical"`,
    Vary: "Accept",
    "Cache-Control": "public, max-age=300",
    "CDN-Cache-Control": AGENT_MARKDOWN_CDN_CACHE_CONTROL,
    "Access-Control-Allow-Origin": "*",
  });
}

export function agentMarkdownNotFound(localeCode: string, sourcePath: string): Response {
  return new Response(
    `# Not found\n\nThere is no Markdown view for \`${sourcePath.replace(/`/g, "")}\`. Markdown views exist for substances, effects, reports, articles, replications, categories and the main indexes. See /llms.txt.\n`,
    {
      status: 404,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Language": contentLanguageFor(localeCode),
        "X-Robots-Tag": "noindex",
        "X-Content-Type-Options": "nosniff",
        Vary: "Accept",
        "Cache-Control": "public, max-age=60",
        "CDN-Cache-Control": "s-maxage=300",
      },
    },
  );
}
