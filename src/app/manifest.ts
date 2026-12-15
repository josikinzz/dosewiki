import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { buildSiteManifest } from "@server/next/siteManifest";
import { localeForHost } from "@server/next/localeHostPolicy";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const locale = localeForHost((await headers()).get("host"));
  return buildSiteManifest(SITE_FLAVOR_CONFIG, locale?.code ?? "en");
}
