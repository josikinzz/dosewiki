import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { isEditorHost } from "@server/next/publicHostPolicy";
import { buildRobotsPolicy } from "@server/next/statusRedirectPolicy";
import { localeForHost } from "@server/next/localeHostPolicy";
import { PUBLIC_LOCALES } from "@/i18n/localeRegistry.mjs";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host");
  const mirror = localeForHost(host);
  const mirrorHost = mirror ? PUBLIC_LOCALES.find((locale) => locale.code === mirror.code)?.publicHost : undefined;
  return buildRobotsPolicy({
    editorHost: isEditorHost(host),
    sitemapUrl: mirrorHost ? `https://${mirrorHost}/sitemap.xml` : undefined,
  });
}
