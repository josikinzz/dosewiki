import { uncompressedOpenDataResponse } from "../../shared";

export const maxDuration = 300;
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Reached only through the middleware rewrite for clients that do not accept
// gzip; middleware answers direct requests to this path with not-found.
export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  return uncompressedOpenDataResponse(request, (await params).path);
}
