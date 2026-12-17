import { headers } from "next/headers";
import { localeForHost } from "@server/next/localeHostPolicy";
import { PUBLIC_SITE } from "@server/next/publicSite";
import { buildOpenSearchDescription } from "@server/agent-markdown/discovery";
import { contentLanguageFor, editionBase } from "@server/agent-markdown/http";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";

export async function GET() {
  const mirror = localeForHost((await headers()).get("host"));
  const origin = editionBase(mirror?.code ?? "en", PUBLIC_SITE.url);
  const language = contentLanguageFor(mirror?.code ?? "en");
  return new Response(
    buildOpenSearchDescription({
      siteName: SITE_FLAVOR_CONFIG.name,
      description: SITE_FLAVOR_CONFIG.description,
      origin,
      searchPath: "/search",
      language,
      iconPath: SITE_FLAVOR_CONFIG.logoPath,
    }),
    {
      headers: {
        "Content-Type": "application/opensearchdescription+xml; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
        "CDN-Cache-Control": "s-maxage=3600, stale-while-revalidate",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
