import { notFound, permanentRedirect, redirect } from "next/navigation";
import { readerLocale, type LiveLocale } from "@server/next/localeHostPolicy";
import { setRequestLocale } from "@/i18n/server";
import {
  buildPublicPageMetadata,
  buildSiteUrl,
  getPublicRoutePath,
  type PublicRouteIdentity,
} from "@server/next/publicSite";

export type ReaderProps<Params = unknown> = {
  params: Promise<{ language: string } & Params>;
};

export async function readerParams<Params extends { language: string }>(params: Promise<Params>) {
  const values = await params;
  const locale = readerLocale(values.language);
  if (!locale) notFound();
  setRequestLocale(locale.code);
  return { ...values, locale };
}

type RouteResult = { kind: "ok" } | { kind: "not-found" } | { kind: "redirect"; target: string };

export function readerResult<T extends RouteResult>(
  result: T,
  locale: LiveLocale,
  permanent?: boolean,
): Extract<T, { kind: "ok" }>;
export function readerResult(result: RouteResult, locale: LiveLocale, permanent = false) {
  if (result.kind === "not-found") notFound();
  if (result.kind === "redirect") {
    const target = locale.pathPrefix + result.target;
    if (permanent) permanentRedirect(target);
    redirect(target);
  }
  return result;
}

export function readerMetadata(result: {
  metadata: { title: string; description: string };
  canonicalRoute: PublicRouteIdentity;
}) {
  return buildPublicPageMetadata({
    title: result.metadata.title,
    description: result.metadata.description,
    route: result.canonicalRoute,
    canonicalUrl: buildSiteUrl(getPublicRoutePath(result.canonicalRoute)),
  });
}
