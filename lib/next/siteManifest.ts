import type { MetadataRoute } from "next";
import { SITE_FLAVOR_CONFIG, type SiteFlavorConfig } from "../../src/config/siteFlavor";
import { LOCALE_REGISTRY, isLocaleCode } from "../../src/i18n/localeRegistry.mjs";

const SHORTCUTS = [
  { name: "Substances", url: "/substances" },
  { name: "Subjective effects", url: "/effects" },
  { name: "Experience reports", url: "/reports" },
  { name: "Search", url: "/search" },
] as const;

export function buildSiteManifest(
  config: SiteFlavorConfig = SITE_FLAVOR_CONFIG,
  localeCode = "en",
): MetadataRoute.Manifest {
  const locale = isLocaleCode(localeCode) ? LOCALE_REGISTRY[localeCode] : LOCALE_REGISTRY.en;
  return {
    id: "/",
    name: config.manifest.name,
    short_name: config.manifest.shortName,
    description: config.description,
    lang: locale.htmlLanguage,
    dir: locale.direction === "rtl" ? "rtl" : "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: config.manifest.backgroundColor,
    theme_color: config.manifest.themeColor,
    icons: config.manifest.icons.map((icon) => ({
      src: icon.src,
      type: icon.type,
      sizes: icon.sizes,
    })),
    shortcuts: SHORTCUTS.map((shortcut) => ({ ...shortcut })),
  };
}
