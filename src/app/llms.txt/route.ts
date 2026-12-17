import { headers } from "next/headers";
import { localeForHost } from "@server/next/localeHostPolicy";
import { buildLlmsTxt } from "@server/next/llmsTxt";

export async function GET() {
  const host = (await headers()).get("host");
  return new Response(buildLlmsTxt(localeForHost(host)?.code ?? "en"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "CDN-Cache-Control": "s-maxage=3600, stale-while-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
