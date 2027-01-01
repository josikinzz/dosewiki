import type { CompressedDocument } from "@server/open-data/compressedDocument";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { createGunzip, gzipSync } from "node:zlib";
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

  return new NextResponse(body, { headers: documentHeaders(name, count, json, gzip) });
}

export function streamOpenDataDocumentResponse(name: string, document: CompressedDocument) {
  const body = Readable.from(document.parts).pipe(createGunzip());
  return new NextResponse(Readable.toWeb(body) as ReadableStream<Uint8Array>, {
    headers: {
      ...downloadHeaders(name, false),
      "X-Open-Data-Count": String(document.count),
      "X-Open-Data-Bytes": String(document.bytes),
      "X-Open-Data-Revision": document.revision,
    },
  });
}

export function downloadHeaders(name: string, gzip: boolean) {
  return {
    "Content-Type": "application/json; charset=utf-8",
    ...(gzip ? { "Content-Encoding": "gzip" } : {}),
    Vary: "Accept-Encoding",
    "Content-Disposition": `attachment; filename="${name}.json"`,
    "Cache-Control": OPEN_DATA_CACHE_CONTROL,
  };
}

function documentHeaders(name: string, count: number, json: string, gzip: boolean) {
  return {
    ...downloadHeaders(name, gzip),
    "X-Open-Data-Count": String(count),
    "X-Open-Data-Bytes": String(Buffer.byteLength(json)),
    "X-Open-Data-Revision": createHash("sha256").update(json).digest("hex"),
  };
}

export const OPEN_DATA_UNCOMPRESSED_PREFIX = "/open-data/uncompressed";

export async function uncompressedOpenDataResponse(request: Request, segments: readonly string[]): Promise<Response> {
  const notFound = () =>
    NextResponse.json({ error: "Not found" }, { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  if (segments.length < 1 || segments.length > 2 || !segments.every((segment) => /^[A-Za-z0-9-]+(?:\.json)?$/.test(segment))) {
    return notFound();
  }
  const source = new URL(`/open-data/${segments.join("/")}`, request.url);
  const upstream = await fetch(source, { method: request.method, headers: { "Accept-Encoding": "gzip" }, cache: "no-store" });
  if (!upstream.ok || (!upstream.body && request.method !== "HEAD")) {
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
  if (request.method === "HEAD") headers.set("Cache-Control", "no-store");
  return new Response(upstream.body, { status: 200, headers });
}
