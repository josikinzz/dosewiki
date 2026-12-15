import { getPublicEffectIndexArticleBySlug } from "@server/data/publicData";
import { enforceRateLimit } from "@server/http/nextRateLimit";
import { applyPublicApiCors } from "@server/public-api/v1";
import { getLocalizedPublicArticlePage } from "@server/translation/localizedRecords";
import {
  isPublicApiArticle,
  projectPublicApiArticleDetail,
  publicApiContentPaths,
} from "@server/public-api/content";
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
    // Only published articles are public; drafts and blog posts answer 404.
    const source = await getPublicEffectIndexArticleBySlug(slug);
    if (!source || !isPublicApiArticle(source)) {
      return publicApiErrorResponse(404, "not_found", "Article not found.");
    }
    const localized = isSourceLocale(locale) ? null : await getLocalizedPublicArticlePage(slug, locale.code);
    return publicApiDetailResponse(
      projectPublicApiArticleDetail(localized?.record ?? source, slug),
      localized ? { locale, review: localized.review, paths: publicApiContentPaths.article(slug) } : null,
    );
  } catch (error) {
    console.error(`Failed to read DoseWiki public API article ${slug}:`, error);
    return publicApiErrorResponse(503, "service_unavailable", "Article data is temporarily unavailable.");
  }
}
