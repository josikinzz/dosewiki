import { PUBLIC_LOCALES } from "../i18n/localeRegistry.mjs";

const ROOT_ROUTE_SEGMENTS = new Set([
  "about",
  "api",
  "articles",
  "blog",
  "category",
  "changes",
  "chemical",
  "chemical-classes",
  "contact",
  "contributors",
  "copyright-disclaimer",
  "data",
  "dev",
  "discord",
  "docs",
  "documentation-style-guide",
  "donate",
  "china",
  "effect",
  "effects",
  "feedback",
  "glossary",
  "interactions",
  "invite",
  "mantras",
  "mechanism",
  "open-data",
  "psychoactive",
  "read",
  "replications",
  "reset-password",
  "reports",
  "review",
  "search",
  "sign-in",
  "subscribe",
  "substances",
  "unauthorized",
  "under-construction",
]);

for (const { pathPrefix } of PUBLIC_LOCALES) {
  if (pathPrefix) ROOT_ROUTE_SEGMENTS.add(pathPrefix.slice(1));
}

export function isReservedRootSegment(slug: string): boolean {
  return ROOT_ROUTE_SEGMENTS.has(slug);
}
