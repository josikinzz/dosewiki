import { getPublicEffectBySlug } from "@server/data/publicData";
import { enforceRateLimit } from "@server/http/nextRateLimit";
import { applyPublicApiCors } from "@server/public-api/v1";
import { getLocalizedPublicEffectPage } from "@server/translation/localizedRecords";
import { projectPublicApiEffectDetail, publicApiContentPaths } from "@server/public-api/content";
import {
  PUBLIC_API_SLUG_RE,
  isSourceLocale,
  publicApiDetailResponse,
  publicApiErrorResponse,
  publicApiOptions,
  readPublicApiLocale,
} from "@server/public-api/routeKit";

export const runtime = "nodejs";

export const OPTIONS = publicApiOptions;

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const rateLimited = await enforceRateLimit(request, "publicContentApiRead");
  if (rateLimited) return applyPublicApiCors(rateLimited);
  const { slug } = await params;
  if (!PUBLIC_API_SLUG_RE.test(slug)) return publicApiErrorResponse(400, "invalid_request", "slug is invalid.");
  const requested = readPublicApiLocale(request);
  if ("response" in requested) return requested.response;
  const { locale } = requested;

  try {
    const localized = isSourceLocale(locale) ? null : await getLocalizedPublicEffectPage(slug, locale.code);
    const effect = localized ? localized.record : await getPublicEffectBySlug(slug);
    if (!effect) return publicApiErrorResponse(404, "not_found", "Effect not found.");
    return publicApiDetailResponse(
      projectPublicApiEffectDetail(effect, slug),
      localized ? { locale, review: localized.review, paths: publicApiContentPaths.effect(slug) } : null,
    );
  } catch (error) {
    console.error(`Failed to read DoseWiki public API effect ${slug}:`, error);
    return publicApiErrorResponse(503, "service_unavailable", "Effect data is temporarily unavailable.");
  }
}
