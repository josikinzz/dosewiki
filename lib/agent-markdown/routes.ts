// Pure mapping from a public page path to its agent (Markdown / JSON) views.
// Middleware bundles this module, so it must stay free of server-only imports.

import { isReservedRootSegment } from "../../src/utils/publicRouteSegments";

export const AGENT_MARKDOWN_ROUTE_PREFIX = "/agent-md";
export const PUBLIC_API_ORIGIN = "https://dose.wiki";

// Existing routes whose own path ends in .md; never shadow them.
const EXISTING_MARKDOWN_ROUTES = new Set(["/glossary.md"]);

export type AgentIndexKind = "substances" | "effects" | "reports" | "articles";

export type AgentRecordRoute =
  | { kind: "home" }
  | { kind: "index"; index: AgentIndexKind }
  | { kind: "substance"; slug: string }
  | { kind: "effect"; slug: string }
  | { kind: "report"; slug: string }
  | { kind: "article"; slug: string }
  | { kind: "replication"; slug: string }
  | { kind: "category"; key: string };

const SLUG = /^[a-z0-9][a-z0-9_-]*$/i;
const EFFECT_STATIC = new Set(["category", "group"]);
const REPORT_STATIC = new Set(["group", "submit"]);
const REPLICATION_STATIC = new Set(["artist", "audio", "more-info", "tutorials", "viewer"]);
const INDEXES: Record<string, AgentIndexKind> = {
  substances: "substances",
  effects: "effects",
  reports: "reports",
  articles: "articles",
};

function decode(segment: string): string | null {
  try {
    const value = decodeURIComponent(segment);
    return SLUG.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function agentRouteForPath(pathname: string): AgentRecordRoute | null {
  const trimmed = pathname.replace(/\/+$/, "");
  if (trimmed === "") return { kind: "home" };
  const segments = trimmed.slice(1).split("/");
  if (segments.length === 1) {
    const index = INDEXES[segments[0]];
    if (index) return { kind: "index", index };
    const slug = decode(segments[0]);
    if (!slug || isReservedRootSegment(slug.toLowerCase())) return null;
    return { kind: "substance", slug: slug.toLowerCase() };
  }
  if (segments.length !== 2) return null;
  const [family, raw] = segments;
  const slug = decode(raw);
  if (!slug) return null;
  switch (family) {
    case "effects":
    case "effect":
      return EFFECT_STATIC.has(slug) ? null : { kind: "effect", slug };
    case "reports":
      return REPORT_STATIC.has(slug) ? null : { kind: "report", slug };
    case "articles":
      return { kind: "article", slug };
    case "replications":
      return REPLICATION_STATIC.has(slug) ? null : { kind: "replication", slug };
    case "category":
      return { kind: "category", key: slug };
    default:
      return null;
  }
}

export function canonicalPathForRoute(route: AgentRecordRoute): string {
  switch (route.kind) {
    case "home": return "/";
    case "index": return `/${route.index}`;
    case "substance": return `/${route.slug}`;
    case "effect": return `/effects/${route.slug}`;
    case "report": return `/reports/${route.slug}`;
    case "article": return `/articles/${route.slug}`;
    case "replication": return `/replications/${route.slug}`;
    case "category": return `/category/${route.key}`;
  }
}

// Read-only JSON API path for a route (hosted on dose.wiki for every host).
export function apiPathForRoute(route: AgentRecordRoute): string | null {
  switch (route.kind) {
    case "home": return null;
    case "index": return route.index === "articles" ? null : `/api/v1/${route.index}`;
    case "substance": return `/api/v1/substances/${route.slug}`;
    case "effect": return `/api/v1/effects/${route.slug}`;
    case "report": return `/api/v1/reports/${route.slug}`;
    case "article": return `/api/v1/articles/${route.slug}`;
    case "replication": return `/api/v1/replications/${route.slug}`;
    case "category": return `/api/v1/categories/${route.key}`;
  }
}

// Locales the JSON API accepts in ?locale= (English, plus the host mirrors).
export function apiUrlForRoute(route: AgentRecordRoute, locale: string, apiLocales: readonly string[]): string | null {
  const path = apiPathForRoute(route);
  if (!path) return null;
  const url = new URL(path, PUBLIC_API_ORIGIN);
  if (locale !== "en" && apiLocales.includes(locale)) url.searchParams.set("locale", locale);
  return url.toString();
}

// The Markdown twin of a public path: `/lsd` -> `/lsd.md`, `/` -> `/index.md`.
export function markdownPathFor(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  if (trimmed === "") return "/index.md";
  if (/^\/read\/[^/]+$/.test(trimmed)) return `${trimmed}/index.md`;
  return `${trimmed}.md`;
}

export type MarkdownRequest = { sourcePath: string; viaExtension: boolean };

const NEGOTIABLE_EXCLUDED = /^\/(?:api|_next|dev|open-data|embed|agent-md|sign-in|invite|reset-password|unauthorized|review)(?:\/|$)/;

// Decides whether a request asks for Markdown, and for which page path.
export function markdownRequestFor(input: {
  pathname: string;
  method: string;
  markdownPreferred: boolean;
  rsc: boolean;
}): MarkdownRequest | null {
  if (input.method !== "GET" && input.method !== "HEAD") return null;
  const { pathname } = input;
  if (pathname.endsWith(".md")) {
    if (EXISTING_MARKDOWN_ROUTES.has(pathname) || pathname.startsWith("/_next/")) return null;
    const base = pathname.slice(0, -".md".length);
    const sourcePath = base === "/index" ? "/" : base.endsWith("/index") ? base.slice(0, -"/index".length) : base;
    if (!sourcePath.startsWith("/") || NEGOTIABLE_EXCLUDED.test(sourcePath)) return null;
    return { sourcePath: sourcePath || "/", viaExtension: true };
  }
  if (!input.markdownPreferred || input.rsc) return null;
  if (NEGOTIABLE_EXCLUDED.test(pathname)) return null;
  const last = pathname.split("/").pop() ?? "";
  if (last.includes(".")) return null;
  return { sourcePath: pathname, viaExtension: false };
}
