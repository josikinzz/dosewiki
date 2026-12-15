import { NextResponse } from "next/server";
import { enforceRateLimit } from "@server/http/nextRateLimit";
import { applyPublicApiCors, getPublicApiResponseHeaders, publicApiError } from "@server/public-api/v1";
import { publicApiOptions } from "@server/public-api/routeKit";

export const runtime = "nodejs";

const OPENAPI_URL = "https://dose.wiki/api/v1/openapi.json";

// Unknown /api/v1 paths answer in the API's own error shape instead of the
// HTML not-found page. Every defined route is more specific, so this only
// catches paths no other handler matches.
async function notFound(request: Request) {
  const rateLimited = await enforceRateLimit(request, "publicContentApiRead");
  if (rateLimited) return applyPublicApiCors(rateLimited);
  const headers = getPublicApiResponseHeaders({ cache: false });
  headers.set("Link", `<${OPENAPI_URL}>; rel="service-desc"`);
  return NextResponse.json(
    publicApiError("not_found", `No API endpoint matches this path. See ${OPENAPI_URL} for the available endpoints.`),
    { status: 404, headers },
  );
}

export const GET = notFound;
export const HEAD = notFound;
export const POST = notFound;
export const PUT = notFound;
export const PATCH = notFound;
export const DELETE = notFound;
export const OPTIONS = publicApiOptions;
