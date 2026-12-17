import { NextResponse } from "next/server";
import {
  PUBLIC_API_VERSION,
  decodePublicApiCursor,
  encodePublicApiCursor,
  getPublicApiCorsHeaders,
  getPublicApiResponseHeaders,
  parsePublicApiLimit,
  publicApiError,
  type PublicApiErrorCode,
} from "./v1";
import {
  PUBLIC_API_SOURCE_LOCALE,
  parsePublicApiLocale,
  projectPublicApiTranslation,
  unsupportedLocaleError,
  type PublicApiLocale,
} from "./locales";
import type { PageReviewState } from "../translation/pageReview";
import type { PublicApiContentPaths } from "./content";

export const PUBLIC_API_SLUG_RE = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

export function publicApiOptions() {
  return new NextResponse(null, { status: 204, headers: getPublicApiCorsHeaders() });
}

export function publicApiErrorResponse(status: number, code: PublicApiErrorCode, message: string) {
  return NextResponse.json(publicApiError(code, message), {
    status,
    headers: getPublicApiResponseHeaders({ cache: false }),
  });
}

export function readPublicApiLocale(request: Request): { locale: PublicApiLocale } | { response: Response } {
  const requested = new URL(request.url).searchParams.get("locale");
  const parsed = parsePublicApiLocale(requested);
  if (!parsed.ok) {
    return {
      response: NextResponse.json(unsupportedLocaleError(requested), {
        status: 400,
        headers: getPublicApiResponseHeaders({ cache: false }),
      }),
    };
  }
  return { locale: parsed.locale };
}

export const isSourceLocale = (locale: PublicApiLocale) => locale.code === PUBLIC_API_SOURCE_LOCALE;

export type PublicApiPageRequest = { limit: number; offset: number };

export function readPublicApiPage(request: Request): PublicApiPageRequest | { response: Response } {
  const { searchParams } = new URL(request.url);
  const limit = parsePublicApiLimit(searchParams.get("limit"));
  if (limit === null) {
    return { response: publicApiErrorResponse(400, "invalid_request", "limit must be an integer between 1 and 100.") };
  }
  const offset = decodePublicApiCursor(searchParams.get("cursor"));
  if (offset === null) {
    return { response: publicApiErrorResponse(400, "invalid_cursor", "cursor is invalid.") };
  }
  return { limit, offset };
}

export function publicApiListResponse<T, P>(
  items: readonly T[],
  { limit, offset }: PublicApiPageRequest,
  project: (item: T) => P,
) {
  if (offset > items.length) {
    return publicApiErrorResponse(400, "invalid_cursor", "cursor is outside the available result set.");
  }
  const page = items.slice(offset, offset + limit);
  const nextOffset = offset + page.length;
  const hasMore = nextOffset < items.length;
  return NextResponse.json(
    {
      data: page.map((item) => project(item)),
      pagination: {
        limit,
        next_cursor: hasMore ? encodePublicApiCursor(nextOffset) : null,
        has_more: hasMore,
      },
      meta: { api_version: PUBLIC_API_VERSION, total: items.length },
    },
    { headers: getPublicApiResponseHeaders() },
  );
}

export function publicApiDetailResponse<D extends object>(
  data: D,
  localized: { locale: PublicApiLocale; review: PageReviewState; paths: PublicApiContentPaths } | null,
) {
  return NextResponse.json(
    localized
      ? {
          data: {
            ...data,
            translation: projectPublicApiTranslation(
              localized.locale,
              localized.review,
              localized.paths.page,
              localized.paths.api,
            ),
          },
          meta: { api_version: PUBLIC_API_VERSION, locale: localized.locale.code },
        }
      : { data, meta: { api_version: PUBLIC_API_VERSION } },
    { headers: getPublicApiResponseHeaders() },
  );
}
