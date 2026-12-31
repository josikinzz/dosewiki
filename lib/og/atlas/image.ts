import manifest from "../../../src/data/atlasSocialCardManifest.generated.json";
import { isEffectIndex } from "../../../src/config/siteFlavor";
import { isLocaleCode } from "../../../src/i18n/localeRegistry.mjs";

const published: Record<string, Record<string, string>> = manifest.cards;

// A canonical URL can point to English even when the page being shared is translated.
// Keep the edition and the selected work separate from indexing decisions.
export function atlasImage(locale: string, path: string, alt: string) {
  if (isEffectIndex() || !isLocaleCode(locale)) return undefined;
  const cards = published[locale];
  const [pathname, query] = path.split("?");
  const params = new URLSearchParams(query);
  const viewer = params.get("viewer");
  const article = params.get("article");
  let target = pathname;
  if (pathname === "/embed/replications") {
    const slug = params.get("slug");
    target = slug
      ? (params.get("kind") === "effect" ? "/effects/" : "/") +
        encodeURIComponent(slug)
      : "/replications";
  }
  if (
    viewer &&
    /^[a-z0-9][a-z0-9_-]*$/.test(viewer) &&
    pathname.startsWith("/replications")
  )
    target = "/replications/" + viewer;
  if (article && (pathname === "/changes" || pathname === "/feedback"))
    target = pathname + "/" + encodeURIComponent(article);
  if (pathname.startsWith("/category/")) {
    const group = pathname.replace("/category/", "/substances/group/");
    if (cards[group] && !cards[path]) target = group;
  }
  // Only published search examples have a query-specific image. Do not encode
  // arbitrary search text (or other user input) into a publicly cached card.
  const url =
    cards[path] ??
    cards[target] ??
    `/api/social/v8/${locale}${target === "/" ? "/home" : target}.jpg`;
  return { path: url, width: 1200, height: 1200, alt };
}
