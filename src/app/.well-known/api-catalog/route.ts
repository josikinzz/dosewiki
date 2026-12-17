import { PUBLIC_SITE } from "@server/next/publicSite";
import { API_CATALOG_CONTENT_TYPE, buildApiCatalog } from "@server/agent-markdown/discovery";

export const dynamic = "force-static";

const HEADERS = {
  "Content-Type": API_CATALOG_CONTENT_TYPE,
  Link: '</.well-known/api-catalog>; rel="api-catalog"',
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "public, max-age=3600",
  "CDN-Cache-Control": "s-maxage=3600, stale-while-revalidate",
  "X-Content-Type-Options": "nosniff",
};

export function GET() {
  return new Response(JSON.stringify(buildApiCatalog(PUBLIC_SITE.url), null, 2), { headers: HEADERS });
}

export function HEAD() {
  return new Response(null, { headers: HEADERS });
}
