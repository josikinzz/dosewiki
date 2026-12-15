import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { NextResponse } from "next/server";
import {
  buildOpenDataDocument,
  OPEN_DATA_CACHE_CONTROL,
  type OpenDataDataset,
} from "@server/open-data/datasets";
import { acceptsGzip } from "@server/agent-markdown/negotiation";

export async function openDataResponse(dataset: OpenDataDataset, request?: Request): Promise<NextResponse> {
  return openDataDocumentResponse(dataset.name, await buildOpenDataDocument(dataset), request);
}

export function openDataDocumentResponse(
  name: string,
  { count, json }: { count: number; json: string },
  request?: Request,
): NextResponse {
  // Without a request we cannot tell what the client accepts, so keep the
  // historical gzip body that every browser and CDN decodes.
  const gzip = request ? acceptsGzip(request.headers.get("accept-encoding")) : true;
  const body = gzip ? new Uint8Array(gzipSync(json)) : json;

  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...(gzip ? { "Content-Encoding": "gzip" } : {}),
      Vary: "Accept-Encoding",
      "Content-Disposition": `attachment; filename="${name}.json"`,
      "Cache-Control": OPEN_DATA_CACHE_CONTROL,
      "X-Open-Data-Count": String(count),
      "X-Open-Data-Bytes": String(Buffer.byteLength(json)),
      "X-Open-Data-Revision": createHash("sha256").update(json).digest("hex"),
    },
  });
}

export const OPEN_DATA_UNCOMPRESSED_PREFIX = "/open-data/uncompressed";

// Serves a client that does not accept gzip. The cached gzip document is read
// back through the CDN (fetch decodes it) and streamed as plain JSON, so no
// dataset is rebuilt and no database read happens on this path.
export async function uncompressedOpenDataResponse(request: Request, segments: readonly string[]): Promise<Response> {
  const notFound = () =>
    NextResponse.json({ error: "Not found" }, { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  if (segments.length < 1 || segments.length > 2 || !segments.every((segment) => /^[A-Za-z0-9-]+(?:\.json)?$/.test(segment))) {
    return notFound();
  }
  const source = new URL(`/open-data/${segments.join("/")}`, request.url);
  const upstream = await fetch(source, { headers: { "Accept-Encoding": "gzip" }, cache: "no-store" });
  if (!upstream.ok || !upstream.body) {
    return upstream.status === 404
      ? notFound()
      : NextResponse.json({ error: "Open data is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    Vary: "Accept-Encoding",
    "Cache-Control": OPEN_DATA_CACHE_CONTROL,
  });
  for (const name of ["Content-Disposition", "X-Open-Data-Count", "X-Open-Data-Bytes", "X-Open-Data-Revision"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: 200, headers });
}
