import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { isEditorHost } from "@server/next/publicHostPolicy";
import { buildMirrorSitemapEntries, buildSitemapEntries } from "@server/next/sitemap";
import { localeForHost } from "@server/next/localeHostPolicy";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host");
  if (isEditorHost(host)) {
    return [];
  }

  const mirror = localeForHost(host);
  if (mirror) {
    return await buildMirrorSitemapEntries(mirror.code);
  }

  return await buildSitemapEntries();
}
