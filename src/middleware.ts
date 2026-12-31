import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { editorPathFloor, getDevRouteDecision } from "@/lib/auth/roles";
import { authSecret } from "@server/auth/runtimePolicy";
import { admitsDevScreenshotViewer } from "@server/auth/devScreenshotViewer";
import {
  getEditorHandoffUrl,
  isPublicHost,
  isPublicRestrictedPath,
  normalizeHost,
} from "@server/next/publicHostPolicy";
import { stripPreviewPrefix } from "@/utils/previewPath";
import { isEffectIndex, SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import {
  CSP_ENFORCEMENT_HEADER,
  CSP_NONCE_REQUEST_HEADER,
  getBrowserSecurityHeaders,
  shouldApplyDocumentCsp,
  usesNonceScriptPolicy,
  type ResponseHeader,
} from "@server/next/cspObservationPolicy";
import {
  FLAVOR_GATED_NOT_FOUND_PATH,
  isFlavorGatedRequestPath,
} from "@server/next/flavorGatedRoutes";
import { isUnavailablePublicDynamicPath, publicSubstanceSlugForPath } from "@server/next/publicRouteAvailability";
import { localeForHost, localeForPathPrefix, localizedArticleRoutePath, localizedIndexRoutePath, localizedNotFoundRoutePath, localizedRecordRoutePath, localizedReplicationViewerRoutePath } from "@server/next/localeHostPolicy";
import {
  getReplicationArtistRouteAlias,
  getReplicationRouteAlias,
} from "@server/next/publicRouteAliases";
import { getSubstanceRouteAlias } from "@server/next/substanceRouteAliases";
import { glossaryHref } from "@/features/language-glossary/glossaryRoutes";
import { glossaryLanguage } from "@/features/language-glossary/languageGlossary";
import {
  getEditorDeliveryDecision,
  isEditorAuthBootstrapPath,
  isEditorBootstrapAsset,
  isPresentationAsset,
  legacyFaviconTarget,
  PRIVATE_CACHE_HEADERS,
} from "@server/next/editorDeliveryPolicy";
import { isReplicationEmbedPath } from "@server/next/replicationEmbedPolicy";
import { isServiceCronRequest } from "@server/http/serviceCronPaths";
import { acceptsGzip, prefersMarkdown } from "@server/agent-markdown/negotiation";
import {
  AGENT_MARKDOWN_ROUTE_PREFIX,
  agentRouteForPath,
  apiUrlForRoute,
  markdownPathFor,
  markdownRequestFor,
} from "@server/agent-markdown/routes";
import { contentLanguageFor } from "@server/agent-markdown/http";
import { LIVE_LOCALE_CODES } from "@server/next/localeHostPolicy";

const R2_UPLOAD_ORIGIN = process.env.NEXT_PUBLIC_EDITOR_BUILD === "true"
  ? process.env.CLOUDFLARE_R2_S3_ENDPOINT
  : undefined;
const IS_DEVELOPMENT = process.env.NODE_ENV !== "production";
const WWW_HOST = "www.dose.wiki";
const APEX_ORIGIN = "https://dose.wiki";

type BrowserSecurityHeaderSet = {
  responseHeaders: ResponseHeader[];
  csp: string;
};

const publicHeadersByHostAndPolicy = new Map<string, BrowserSecurityHeaderSet>();
const PUBLIC_HEADER_CACHE_LIMIT = 16;

function getPublicSecurityHeaderSet(
  host: string | null,
  pathname: string,
): BrowserSecurityHeaderSet {
  const isReplicationEmbed = isReplicationEmbedPath(pathname);
  const cacheKey = `${normalizeHost(host)}|${isReplicationEmbed ? "replication-embed" : "public"}`;
  const cached = publicHeadersByHostAndPolicy.get(cacheKey);

  if (cached) {
    return cached;
  }

  const responseHeaders = getBrowserSecurityHeaders({
    host,
    pathname: isReplicationEmbed ? pathname : "/",
    nonce: undefined,
    isDevelopment: isReplicationEmbed ? process.env.NODE_ENV === "development" : IS_DEVELOPMENT,
  });
  const csp = responseHeaders.find(
    (header) => header.key === CSP_ENFORCEMENT_HEADER,
  )?.value;

  if (!csp) {
    throw new Error(
      "Browser security policy did not produce an enforced CSP header.",
    );
  }

  const headerSet: BrowserSecurityHeaderSet = { responseHeaders, csp };

  if (publicHeadersByHostAndPolicy.size < PUBLIC_HEADER_CACHE_LIMIT) {
    publicHeadersByHostAndPolicy.set(cacheKey, headerSet);
  }

  return headerSet;
}

const MIRROR_CRAWLER_FILES = new Set([
  "/robots.txt",
  "/sitemap.xml",
  "/llms.txt",
  "/llms-full.txt",
  "/.well-known/api-catalog",
  "/opensearch.xml",
]);

const API_LOCALE_CODES: readonly string[] = ["en", ...LIVE_LOCALE_CODES];
const OPEN_DATA_UNCOMPRESSED_PREFIX = "/open-data/uncompressed";
const OPEN_DATA_DOWNLOAD_PATH = /^\/open-data\/(?:[A-Za-z]+|[A-Za-z0-9-]+\/[A-Za-z]+)\.json$/;
const INTERNAL_ONLY_PATH = new RegExp(`^(?:${AGENT_MARKDOWN_ROUTE_PREFIX}|${OPEN_DATA_UNCOMPRESSED_PREFIX})(?:/|$)`);
const DISCOVERY_LINKS = [
  '</llms.txt>; rel="describedby"; type="text/plain"',
  '<https://dose.wiki/api/v1/openapi.json>; rel="service-desc"; type="application/vnd.oai.openapi+json"',
  '</.well-known/api-catalog>; rel="api-catalog"',
  '</sitemap.xml>; rel="sitemap"; type="application/xml"',
].join(", ");

type ServedLocale = { code: string; path: string };

// The locale a public path is served in, and the page path inside that
// edition: `/read/ar/lsd` -> ar + `/lsd`; a mirror host keeps its path.
// Null for locale paths the HTML routes also refuse.
function servedLocaleFor(host: string | null, pathname: string): ServedLocale | null {
  const localeHost = localeForHost(host);
  if (pathname === "/read" || pathname.startsWith("/read/")) {
    const reader = localeForPathPrefix(pathname);
    if (isEffectIndex() || localeHost || !reader || !reader.pathPrefix.startsWith("/read/")) return null;
    return { code: reader.code, path: pathname.slice(reader.pathPrefix.length) || "/" };
  }
  if (!localeHost && localeForPathPrefix(pathname)) return null;
  return { code: localeHost?.code ?? "en", path: pathname };
}

function canonicalAgentPath(pathname: string): string {
  const route = agentRouteForPath(pathname);
  if (route?.kind === "substance") {
    const alias = getSubstanceRouteAlias(route.slug);
    return alias ? `/${alias}` : pathname;
  }
  if (route?.kind === "replication") {
    const alias = getReplicationRouteAlias(route.slug);
    return alias ? `/replications/${alias}` : pathname;
  }
  return pathname;
}

// Rewrites `/{path}.md` and Markdown-preferring requests to the internal
// Markdown route. Returns null to continue with normal handling.
function getAgentMarkdownRewrite(request: NextRequest): URL | null {
  const markdown = markdownRequestFor({
    pathname: request.nextUrl.pathname,
    method: request.method,
    markdownPreferred: prefersMarkdown(request.headers.get("accept")),
    rsc: request.headers.has("rsc") || request.headers.has("next-router-prefetch"),
  });
  if (!markdown) return null;
  const served = servedLocaleFor(request.headers.get("host"), markdown.sourcePath);
  const path = served && !isFlavorGatedRequestPath(served.path) ? canonicalAgentPath(served.path) : null;
  // Substance and replication slugs are checked against the build manifest,
  // as the HTML routes do, so an unknown slug costs no data read.
  const hasView = path !== null
    && agentRouteForPath(path) !== null
    && !isUnavailablePublicDynamicPath(path);
  // A negotiated request for a page without a Markdown view keeps its HTML.
  if (!hasView && !markdown.viaExtension) return null;
  const target = request.nextUrl.clone();
  target.search = "";
  target.pathname = hasView && served && path
    ? `${AGENT_MARKDOWN_ROUTE_PREFIX}/${served.code}${path === "/" ? "" : path}`
    : `${AGENT_MARKDOWN_ROUTE_PREFIX}/${served?.code ?? "en"}/_missing`;
  return target;
}

function isPublicDocumentPath(pathname: string): boolean {
  if (/^\/(?:api|_next|open-data|agent-md|ingest|\.well-known)(?:\/|$)/.test(pathname)) return false;
  const last = pathname.split("/").pop() ?? "";
  return !last.includes(".");
}

// Discovery Link and Content-Language headers for public HTML documents.
// Never Vary: Accept here, so the HTML cache entry is not split.
function withPublicDocumentHeaders(request: NextRequest, appPath: string, response: NextResponse): NextResponse {
  if (!isPublicDocumentPath(appPath) || request.headers.has("rsc")) return response;
  const served = servedLocaleFor(request.headers.get("host"), appPath);
  response.headers.set("Content-Language", contentLanguageFor(served?.code ?? "en"));
  const links = [DISCOVERY_LINKS];
  const route = served && !isFlavorGatedRequestPath(served.path) ? agentRouteForPath(served.path) : null;
  const realRoute = route?.kind === "substance" ? (publicSubstanceSlugForPath(served!.path) ? route : null) : route;
  if (realRoute && served) {
    links.push(`<${markdownPathFor(appPath)}>; rel="alternate"; type="text/markdown"`);
    const apiUrl = apiUrlForRoute(realRoute, served.code, API_LOCALE_CODES);
    if (apiUrl) links.push(`<${apiUrl}>; rel="alternate"; type="application/json"`);
  }
  response.headers.set("Link", links.join(", "));
  return response;
}

function getBrowserPolicyContext(request: NextRequest, appPath: string, privateResponse = false) {
  const pathname = appPath;
  const usesNonce = usesNonceScriptPolicy(pathname, privateResponse);
  const isPublicReplicationEmbed = !privateResponse
    && request.nextUrl.pathname === pathname
    && isReplicationEmbedPath(pathname);
  let nonce: string | undefined;
  let headerSet: BrowserSecurityHeaderSet;

  if (usesNonce) {
    nonce = crypto.randomUUID();
    const responseHeaders = getBrowserSecurityHeaders({
      host: request.headers.get("host"),
      pathname,
      nonce,
      r2UploadOrigin: R2_UPLOAD_ORIGIN,
      isDevelopment: IS_DEVELOPMENT,
      editorOrigin: privateResponse,
    });
    const csp = responseHeaders.find(
      (header) => header.key === CSP_ENFORCEMENT_HEADER,
    )?.value;

    if (!csp) {
      throw new Error(
        "Browser security policy did not produce an enforced CSP header.",
      );
    }

    headerSet = { responseHeaders, csp };
  } else {
    headerSet = getPublicSecurityHeaderSet(
      request.headers.get("host"),
      isPublicReplicationEmbed ? pathname : "/",
    );
  }

  const appliesDocumentCsp = shouldApplyDocumentCsp(pathname);
  const overridesRequestHeaders = nonce !== undefined
    || request.headers.has(CSP_NONCE_REQUEST_HEADER)
    || (appliesDocumentCsp && request.headers.has(CSP_ENFORCEMENT_HEADER));
  const requestHeaders = overridesRequestHeaders ? new Headers(request.headers) : undefined;

  if (requestHeaders) {
    requestHeaders.delete(CSP_NONCE_REQUEST_HEADER);
    if (appliesDocumentCsp) {
      if (nonce) {
        requestHeaders.set(CSP_NONCE_REQUEST_HEADER, nonce);
      }
      requestHeaders.set(CSP_ENFORCEMENT_HEADER, headerSet.csp);
    }
  }

  return {
    requestHeaders,
    secure(response: NextResponse): NextResponse {
      if (isPublicReplicationEmbed) response.headers.delete("X-Frame-Options");
      for (const { key, value } of headerSet.responseHeaders) {
        if (key === CSP_ENFORCEMENT_HEADER && !appliesDocumentCsp) {
          continue;
        }
        response.headers.set(key, value);
      }
      if (privateResponse) {
        for (const [key, value] of PRIVATE_CACHE_HEADERS) response.headers.set(key, value);
        response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
        const vary = new Set((response.headers.get("Vary") ?? "").split(",").map((value) => value.trim()).filter(Boolean));
        vary.add("Cookie");
        response.headers.set("Vary", [...vary].join(", "));
      }
      return response;
    },
  };
}

const GLOSSARY_PATH = "/glossary";
const GLOSSARY_LOCALE_PATH = /^\/glossary\/([^/]+)\/?$/;

type GlossaryLocaleRoute = { type: "redirect" | "rewrite"; url: URL };

function getGlossaryLocaleRoute(
  request: NextRequest,
  appPath: string,
  onMirrorHost: boolean,
): GlossaryLocaleRoute | null {
  if (appPath === GLOSSARY_PATH) {
    const locale = request.nextUrl.searchParams.get("locale");
    if (onMirrorHost || !locale || locale === "en") return null;
    const destination = glossaryHref(locale);
    if (destination.startsWith("https://")) {
      return { type: "redirect", url: new URL(destination) };
    }
    const targetUrl = request.nextUrl.clone();
    targetUrl.pathname = glossaryLanguage(locale)
      ? `${GLOSSARY_PATH}/${encodeURIComponent(locale)}`
      : FLAVOR_GATED_NOT_FOUND_PATH;
    return { type: "rewrite", url: targetUrl };
  }

  const match = appPath.match(GLOSSARY_LOCALE_PATH);
  if (!match) return null;
  let locale: string;
  try {
    locale = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  if (locale !== "en" && !glossaryLanguage(locale)) return null;
  return { type: "redirect", url: new URL(glossaryHref(locale), request.url) };
}

function getSubstanceAliasRedirectUrl(
  request: NextRequest,
  appPath: string,
): URL | null {
  const slug = appPath.replace(/^\/|\/$/g, "");

  if (!slug || slug.includes("/")) {
    return null;
  }

  const aliasTarget = getSubstanceRouteAlias(slug);

  if (!aliasTarget) {
    return null;
  }

  const targetUrl = request.nextUrl.clone();
  targetUrl.pathname = `/${aliasTarget}`;
  return targetUrl;
}

function getSubstanceCaseRedirectUrl(
  request: NextRequest,
  appPath: string,
): URL | null {
  const match = appPath.match(/^\/([^/]+)$/);
  if (!match || match[1] === match[1].toLowerCase()) {
    return null;
  }

  const slug = publicSubstanceSlugForPath(appPath);
  if (!slug) {
    return null;
  }

  const targetUrl = request.nextUrl.clone();
  targetUrl.pathname = `/${slug}`;
  return targetUrl;
}

function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function getReplicationAliasRedirectUrl(
  request: NextRequest,
  appPath: string,
): URL | null {
  const match = appPath.match(/^\/replications\/([^/]+)\/?$/);

  if (!match) {
    return null;
  }

  const aliasTarget = getReplicationRouteAlias(decodePathSegment(match[1]));

  if (!aliasTarget) {
    return null;
  }

  const targetUrl = request.nextUrl.clone();
  targetUrl.pathname = `/replications/${aliasTarget}`;
  return targetUrl;
}

const REPLICATION_VIEWER_ROUTE_PREFIX = "/replications/viewer/";

function getReplicationViewerRewriteUrl(
  request: NextRequest,
  appPath: string,
): URL | null {
  // Keep query-dependent metadata off the cached artist page.
  const artist = /^\/replications\/artist\/[^/]+$/.test(appPath);
  if ((!artist && appPath !== "/replications") || request.headers.has("rsc")) {
    return null;
  }

  const viewerSlug = request.nextUrl.searchParams.get("viewer");

  if (!viewerSlug || !/^[a-z0-9][a-z0-9_-]*$/.test(viewerSlug)) {
    return null;
  }

  const mirrorHost = localeForHost(request.headers.get("host"));
  const targetUrl = request.nextUrl.clone();
  if (artist) {
    targetUrl.pathname = `${mirrorHost?.pathPrefix ?? ""}${appPath}/viewer/${viewerSlug}`;
    return targetUrl;
  }
  targetUrl.pathname = mirrorHost
    ? localizedReplicationViewerRoutePath(mirrorHost, viewerSlug)
    : `${REPLICATION_VIEWER_ROUTE_PREFIX}${viewerSlug}`;
  return targetUrl;
}

function getReplicationArtistAliasRedirectUrl(
  request: NextRequest,
  appPath: string,
): URL | null {
  const match = appPath.match(/^\/replications\/artist\/([^/]+)\/?$/);

  if (!match) {
    return null;
  }

  const aliasTarget = getReplicationArtistRouteAlias(
    decodePathSegment(match[1]),
  );

  if (!aliasTarget) {
    return null;
  }

  const targetUrl = request.nextUrl.clone();
  targetUrl.pathname = `/replications/artist/${aliasTarget}`;
  return targetUrl;
}

function getLegacySearchRedirectUrl(
  request: NextRequest,
  appPath: string,
): URL | null {
  const match = appPath.match(/^\/search\/([^/]+)\/?$/);

  if (!match) {
    return null;
  }

  const query = decodePathSegment(match[1]);

  const targetUrl = request.nextUrl.clone();
  targetUrl.pathname = "/search";
  targetUrl.search = "";

  const trimmedQuery = query.trim();
  if (trimmedQuery) {
    targetUrl.searchParams.set("q", trimmedQuery);
  }

  return targetUrl;
}

export async function middleware(request: NextRequest) {
  const requestPath = request.nextUrl.pathname;
  const previewAppPath = isEffectIndex() ? null : stripPreviewPrefix(requestPath);
  const isPreviewRequest = previewAppPath !== null;
  const appPath = previewAppPath ?? requestPath;
  const delivery = getEditorDeliveryDecision({
    host: request.headers.get("host"),
    editorBuild: process.env.NEXT_PUBLIC_EDITOR_BUILD === "true",
    allowedHosts: process.env.DOSEWIKI_EDITOR_ALLOWED_HOSTS,
    development: IS_DEVELOPMENT,
  });
  const browserPolicy = getBrowserPolicyContext(request, appPath, delivery !== "public");
  const publicDocument = (response: NextResponse) =>
    delivery === "public" ? withPublicDocumentHeaders(request, appPath, response) : response;

  const isServiceCron = isServiceCronRequest(request.method, requestPath);
  if (delivery === "closed" && !(isServiceCron && process.env.NEXT_PUBLIC_EDITOR_BUILD === "true")) {
    return browserPolicy.secure(new NextResponse("Editor deployment is unavailable.", { status: 503 }));
  }
  if (INTERNAL_ONLY_PATH.test(requestPath)) {
    return browserPolicy.secure(
      NextResponse.rewrite(new URL(FLAVOR_GATED_NOT_FOUND_PATH, request.url), {
        request: { headers: browserPolicy.requestHeaders },
      }),
    );
  }
  if (delivery === "public") {
    const agentMarkdownUrl = getAgentMarkdownRewrite(request);
    if (agentMarkdownUrl) {
      if (normalizeHost(request.headers.get("host")) === WWW_HOST && !isEffectIndex()) {
        return browserPolicy.secure(NextResponse.redirect(new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, APEX_ORIGIN), 308));
      }
      return browserPolicy.secure(
        NextResponse.rewrite(agentMarkdownUrl, { request: { headers: browserPolicy.requestHeaders } }),
      );
    }
    if (
      OPEN_DATA_DOWNLOAD_PATH.test(requestPath)
      && (request.method === "GET" || request.method === "HEAD")
      && !acceptsGzip(request.headers.get("accept-encoding"))
    ) {
      const plainUrl = request.nextUrl.clone();
      plainUrl.pathname = `${OPEN_DATA_UNCOMPRESSED_PREFIX}${requestPath.slice("/open-data".length)}`;
      return browserPolicy.secure(NextResponse.rewrite(plainUrl, { request: { headers: browserPolicy.requestHeaders } }));
    }
  }
  const faviconTarget = legacyFaviconTarget(requestPath, SITE_FLAVOR_CONFIG.faviconPath);
  if (faviconTarget) {
    return browserPolicy.secure(NextResponse.redirect(new URL(faviconTarget, request.url), 307));
  }
  if (delivery === "public" ? isPresentationAsset(requestPath) : isEditorBootstrapAsset(requestPath)) {
    return browserPolicy.secure(NextResponse.next());
  }
  if (delivery === "public" && normalizeHost(request.headers.get("host")) === WWW_HOST && !isEffectIndex()) {
    const apexUrl = new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, APEX_ORIGIN);
    return browserPolicy.secure(NextResponse.redirect(apexUrl, 308));
  }
  const isArticleRevalidation = request.method === "POST"
    && requestPath === "/api/dev/revalidate-article";
  if (delivery === "editor" && !isEditorAuthBootstrapPath(appPath) && !isArticleRevalidation && !isServiceCron) {
    const token = await getToken({ req: request, secret: authSecret });
    const decision = getDevRouteDecision({
      pathname: appPath,
      search: request.nextUrl.search,
      email: token?.email,
      role: token?.role,
      floor: editorPathFloor(appPath),
    });
    if (decision.type !== "allow") {
      if (appPath.startsWith("/api/") || request.headers.get("rsc") === "1" || requestPath.startsWith("/_next/data/")) {
        return browserPolicy.secure(NextResponse.json(
          { error: decision.type === "sign-in" ? "Authentication required" : "Forbidden" },
          { status: decision.type === "sign-in" ? 401 : 403 },
        ));
      }
      const destination = new URL(decision.type === "sign-in" ? "/sign-in" : "/unauthorized", request.url);
      destination.searchParams.set(decision.type === "sign-in" ? "callbackUrl" : "from",
        decision.type === "sign-in" ? decision.callbackUrl : decision.from);
      return browserPolicy.secure(NextResponse.redirect(destination));
    }
  }

  if (isFlavorGatedRequestPath(appPath)) {
    return browserPolicy.secure(
      NextResponse.rewrite(new URL(FLAVOR_GATED_NOT_FOUND_PATH, request.url), {
        request: { headers: browserPolicy.requestHeaders },
      }),
    );
  }

  const publicHost = isPublicHost(request.headers.get("host"))
    || process.env.NEXT_PUBLIC_EDITOR_BUILD === "false";
  const editorHandoffUrl = getEditorHandoffUrl(
    appPath,
    request.nextUrl.search,
    publicHost,
  );

  if (editorHandoffUrl) {
    return browserPolicy.secure(NextResponse.redirect(editorHandoffUrl));
  }

  if (publicHost && isPublicRestrictedPath(appPath)) {
    return browserPolicy.secure(NextResponse.redirect(new URL("/", request.url)));
  }

  const legacySearchRedirectUrl = getLegacySearchRedirectUrl(request, appPath);

  if (legacySearchRedirectUrl) {
    return browserPolicy.secure(NextResponse.redirect(legacySearchRedirectUrl, 308));
  }

  const substanceCaseRedirectUrl = getSubstanceCaseRedirectUrl(request, appPath);

  if (substanceCaseRedirectUrl) {
    return browserPolicy.secure(NextResponse.redirect(substanceCaseRedirectUrl, 308));
  }

  const substanceAliasRedirectUrl = getSubstanceAliasRedirectUrl(
    request,
    appPath,
  );

  if (substanceAliasRedirectUrl) {
    return browserPolicy.secure(NextResponse.redirect(substanceAliasRedirectUrl, 308));
  }

  const replicationAliasRedirectUrl = getReplicationAliasRedirectUrl(
    request,
    appPath,
  );

  if (replicationAliasRedirectUrl) {
    return browserPolicy.secure(NextResponse.redirect(replicationAliasRedirectUrl, 308));
  }

  const replicationArtistAliasRedirectUrl =
    getReplicationArtistAliasRedirectUrl(request, appPath);

  if (replicationArtistAliasRedirectUrl) {
    return browserPolicy.secure(
      NextResponse.redirect(replicationArtistAliasRedirectUrl, 301),
    );
  }

  const readerPath = appPath.startsWith("/read/");
  const prefixLocale = localeForPathPrefix(appPath);
  const localeHost = localeForHost(request.headers.get("host"));
  const reader = readerPath ? prefixLocale : null;
  const routePath = reader ? appPath.slice(reader.pathPrefix.length) || "/" : appPath;
  if (
    (readerPath && (isEffectIndex() || !reader)) ||
    (!readerPath && !localeHost && prefixLocale) ||
    routePath.startsWith(REPLICATION_VIEWER_ROUTE_PREFIX) ||
    /^\/replications\/artist\/[^/]+\/viewer\//.test(routePath)
  ) {
    return browserPolicy.secure(
      NextResponse.rewrite(new URL(FLAVOR_GATED_NOT_FOUND_PATH, request.url), {
        request: { headers: browserPolicy.requestHeaders },
      }),
    );
  }
  if (reader && localeHost) {
    return browserPolicy.secure(NextResponse.redirect(new URL(appPath + request.nextUrl.search, APEX_ORIGIN), 308));
  }

  const replicationViewerRewriteUrl = getReplicationViewerRewriteUrl(request, routePath);
  if (replicationViewerRewriteUrl) {
    if (reader) replicationViewerRewriteUrl.pathname = reader.pathPrefix + replicationViewerRewriteUrl.pathname;
    return browserPolicy.secure(
      NextResponse.rewrite(replicationViewerRewriteUrl, {
        request: { headers: browserPolicy.requestHeaders },
      }),
    );
  }

  if (isUnavailablePublicDynamicPath(appPath)) {
    const mirrorHost = localeForHost(request.headers.get("host"));
    const target = mirrorHost
      ? localizedNotFoundRoutePath(mirrorHost)
      : FLAVOR_GATED_NOT_FOUND_PATH;
    return browserPolicy.secure(
      NextResponse.rewrite(new URL(target, request.url), {
        status: mirrorHost ? 404 : undefined,
        request: { headers: browserPolicy.requestHeaders },
      }),
    );
  }

  if (isPreviewRequest) {
    const launchedUrl = request.nextUrl.clone();
    launchedUrl.pathname = appPath;
    return browserPolicy.secure(NextResponse.redirect(launchedUrl, 308));
  }

  const localizedSlug = localeHost ? publicSubstanceSlugForPath(appPath) : null;
  if (localeHost && localizedSlug) {
    const mirrorUrl = request.nextUrl.clone();
    mirrorUrl.pathname = localizedArticleRoutePath(localeHost, localizedSlug);
    return browserPolicy.secure(publicDocument(
      NextResponse.rewrite(mirrorUrl, { request: { headers: browserPolicy.requestHeaders } }),
    ));
  }
  const localizedRecord = localeHost ? localizedRecordRoutePath(localeHost, appPath) : null;
  if (localeHost && localizedRecord) {
    const mirrorUrl = request.nextUrl.clone();
    mirrorUrl.pathname = localizedRecord.path;
    return browserPolicy.secure(publicDocument(
      NextResponse.rewrite(mirrorUrl, { request: { headers: browserPolicy.requestHeaders } }),
    ));
  }
  const localizedIndexPath = localeHost ? localizedIndexRoutePath(localeHost, appPath) : null;
  if (localeHost && localizedIndexPath) {
    const mirrorUrl = request.nextUrl.clone();
    mirrorUrl.pathname = localizedIndexPath;
    return browserPolicy.secure(publicDocument(
      NextResponse.rewrite(mirrorUrl, { request: { headers: browserPolicy.requestHeaders } }),
    ));
  }
  const glossaryLocaleRoute = getGlossaryLocaleRoute(request, appPath, Boolean(localeHost));
  if (glossaryLocaleRoute?.type === "redirect") {
    return browserPolicy.secure(NextResponse.redirect(glossaryLocaleRoute.url, 308));
  }
  if (glossaryLocaleRoute?.type === "rewrite") {
    return browserPolicy.secure(
      NextResponse.rewrite(glossaryLocaleRoute.url, {
        request: { headers: browserPolicy.requestHeaders },
      }),
    );
  }

  if (delivery === "editor" || !request.nextUrl.pathname.startsWith("/dev")) {
    const response = NextResponse.next({ request: { headers: browserPolicy.requestHeaders } });
    if (readerPath || (localeHost && !MIRROR_CRAWLER_FILES.has(appPath))) response.headers.set("X-Robots-Tag", "noindex, follow");
    return browserPolicy.secure(publicDocument(response));
  }

  if (admitsDevScreenshotViewer({ method: request.method, pathname: request.nextUrl.pathname, headers: request.headers })) {
    return browserPolicy.secure(
      NextResponse.next({ request: { headers: browserPolicy.requestHeaders } }),
    );
  }

  const token = await getToken({
    req: request,
    secret: authSecret,
  });

  const decision = getDevRouteDecision({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    email: token?.email,
    role: token?.role,
    floor: editorPathFloor(request.nextUrl.pathname),
  });

  if (decision.type === "sign-in") {
    const signInUrl = new URL("/sign-in", request.url);
    signInUrl.searchParams.set("callbackUrl", decision.callbackUrl);
    return browserPolicy.secure(NextResponse.redirect(signInUrl));
  }

  if (decision.type === "unauthorized") {
    const unauthorizedUrl = new URL("/unauthorized", request.url);
    unauthorizedUrl.searchParams.set("from", decision.from);
    return browserPolicy.secure(NextResponse.redirect(unauthorizedUrl));
  }

  return browserPolicy.secure(
    NextResponse.next({ request: { headers: browserPolicy.requestHeaders } }),
  );
}

export const config = {
  matcher: ["/:path*"],
};
