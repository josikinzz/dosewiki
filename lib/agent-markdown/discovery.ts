// Pure builders for machine discovery documents.

export const API_CATALOG_CONTENT_TYPE = 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"';
export const PUBLIC_API_ROOT = "https://dose.wiki/api/v1";

// RFC 9727 API catalog: one linkset entry anchored at the read-only API.
export function buildApiCatalog(siteUrl: string) {
  return {
    linkset: [
      {
        anchor: PUBLIC_API_ROOT,
        "service-desc": [{ href: `${PUBLIC_API_ROOT}/openapi.json`, type: "application/vnd.oai.openapi+json" }],
        "service-doc": [
          { href: PUBLIC_API_ROOT, type: "text/html" },
          { href: new URL("/llms.txt", siteUrl).toString(), type: "text/plain" },
        ],
        "service-meta": [{ href: `${PUBLIC_API_ROOT}/meta`, type: "application/json" }],
        status: [{ href: `${PUBLIC_API_ROOT}/meta`, type: "application/json" }],
      },
    ],
  };
}

function xml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function buildOpenSearchDescription(input: {
  siteName: string;
  description: string;
  origin: string;
  searchPath: string;
  language: string;
  iconPath: string;
}): string {
  const template = `${input.origin}${input.searchPath}?q={searchTerms}`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/" xmlns:moz="http://www.mozilla.org/2006/browser/search/">
  <ShortName>${xml(input.siteName.slice(0, 16))}</ShortName>
  <Description>${xml(input.description.slice(0, 1024))}</Description>
  <InputEncoding>UTF-8</InputEncoding>
  <Language>${xml(input.language)}</Language>
  <Image type="image/png">${xml(new URL(input.iconPath, input.origin).toString())}</Image>
  <Url type="text/html" method="get" template="${xml(template)}"/>
  <Url type="application/json" method="get" template="${xml(`${PUBLIC_API_ROOT}/search?q={searchTerms}`)}"/>
  <Url type="application/opensearchdescription+xml" rel="self" template="${xml(`${input.origin}/opensearch.xml`)}"/>
  <moz:SearchForm>${xml(`${input.origin}${input.searchPath}`)}</moz:SearchForm>
</OpenSearchDescription>
`;
}
