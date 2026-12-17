import { getPublicEffects } from "@server/data/publicData";
import { enforceRateLimit } from "@server/http/nextRateLimit";
import { applyPublicApiCors } from "@server/public-api/v1";
import { projectPublicApiEffectPreview } from "@server/public-api/content";
import {
  publicApiErrorResponse,
  publicApiListResponse,
  publicApiOptions,
  readPublicApiPage,
} from "@server/public-api/routeKit";

export const runtime = "nodejs";

export const OPTIONS = publicApiOptions;

export async function GET(request: Request) {
  const rateLimited = await enforceRateLimit(request, "publicContentApiRead");
  if (rateLimited) return applyPublicApiCors(rateLimited);
  const page = readPublicApiPage(request);
  if ("response" in page) return page.response;

  try {
    const effects = await getPublicEffects();
    return publicApiListResponse(effects, page, projectPublicApiEffectPreview);
  } catch (error) {
    console.error("Failed to read DoseWiki public API effects:", error);
    return publicApiErrorResponse(503, "service_unavailable", "Effect data is temporarily unavailable.");
  }
}
