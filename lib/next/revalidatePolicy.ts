// How long a public page may serve its prerendered HTML before Next regenerates
// it. Next reads `export const revalidate` statically, so each route file
// repeats the literal; revalidatePolicy.test.ts checks every route against
// these values.

// Editorial writes publish signed on-demand revalidation for the paths and
// data tags they change (lib/next/publicCacheContract.ts), so the timer is
// only a backstop.
export const PUBLIC_CONTENT_REVALIDATE_SECONDS = 86_400;

// Mirror pages whose translations no publication invalidates: effect, report
// and library article translations, and the localized lists and taxonomy
// pages built from them. Mirror substance articles and the substance index
// are invalidated by article-translation publication and use the content
// window.
export const PUBLIC_MIRROR_UNREVALIDATED_REVALIDATE_SECONDS = 21_600;

export const PUBLIC_GLOSSARY_REVALIDATE_SECONDS = 60;

const MIRROR_PREFIXES = ["zh", "ru", "fa"] as const;
const MIRROR_ON_DEMAND_ROUTES = new Set(["[slug]", "substances"]);

// `route` is the directory of a page or layout relative to src/app, e.g.
// "zh/effects/[effectSlug]".
export function expectedPageRevalidateSeconds(route: string): number {
  const segments = route.split("/").filter(Boolean);
  const [first, second] = segments;
  const mirrored = (MIRROR_PREFIXES as readonly string[]).includes(first ?? "");
  const routeHead = mirrored ? second : first;
  if (routeHead === "glossary") return PUBLIC_GLOSSARY_REVALIDATE_SECONDS;
  if (mirrored && routeHead && !MIRROR_ON_DEMAND_ROUTES.has(routeHead)) {
    return PUBLIC_MIRROR_UNREVALIDATED_REVALIDATE_SECONDS;
  }
  return PUBLIC_CONTENT_REVALIDATE_SECONDS;
}
