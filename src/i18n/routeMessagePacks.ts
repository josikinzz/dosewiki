export const CLIENT_MESSAGE_LOCALES = [
  "zh-Hans",
  "ru",
  "fa",
  "ar",
  "cs",
  "de",
  "es",
  "fr",
  "hi",
  "ja",
  "ko",
  "nl",
  "pl",
  "pt",
] as const;
export type ClientMessageLocale = (typeof CLIENT_MESSAGE_LOCALES)[number];

export const ROUTE_MESSAGE_PACKS = ["home", "article", "effects", "indexes", "replications", "reports", "glossary", "docs", "site"] as const;
export type RouteMessagePack = (typeof ROUTE_MESSAGE_PACKS)[number];

export const MIRROR_ROUTE_DIRECTORY_PACKS: Readonly<Record<string, RouteMessagePack>> = {
  about: "site",
  changes: "site",
  contributors: "site",
  docs: "docs",
  search: "site",
  unroutable: "site",
  category: "indexes",
  "chemical-classes": "indexes",
  psychoactive: "indexes",
  substances: "indexes",
  effects: "effects",
  glossary: "glossary",
  replications: "replications",
  reports: "reports",
};

export function routeMessagePack(segments: readonly string[]): RouteMessagePack {
  const [first, ...rest] = segments.filter((segment) => !/^[(_/]/.test(segment));
  if (first === undefined) return "home";
  if (first === "articles") return rest.length > 0 ? "article" : "indexes";
  return MIRROR_ROUTE_DIRECTORY_PACKS[first] ?? (rest.length === 0 ? "article" : "site");
}
