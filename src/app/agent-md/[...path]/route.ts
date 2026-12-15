import { enforceRateLimit } from "@server/http/nextRateLimit";
import { loadAgentMarkdown } from "@server/agent-markdown/load";
import { agentMarkdownHeaders, agentMarkdownNotFound } from "@server/agent-markdown/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Internal target of the middleware rewrite for `/{path}.md` and for
// `Accept: text/markdown`. The first segment is the served locale code.
// Middleware answers direct requests to /agent-md with not-found.
export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const [localeCode = "en", ...segments] = (await params).path;
  const rateLimited = await enforceRateLimit(request, "publicContentApiRead", { keySuffix: "agent-markdown" });
  if (rateLimited) return rateLimited;

  const sourcePath = `/${segments.join("/")}`;
  try {
    const result = await loadAgentMarkdown({ localeCode, sourcePath });
    if (result.status === 404) return agentMarkdownNotFound(result.locale, sourcePath);
    return new Response(result.markdown, { headers: agentMarkdownHeaders(result) });
  } catch (error) {
    console.error(`Failed to render agent Markdown for ${localeCode}${sourcePath}:`, error);
    return new Response("# Temporarily unavailable\n\nThis record could not be read. Retry later.\n", {
      status: 503,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "X-Robots-Tag": "noindex",
        "Cache-Control": "no-store",
        "CDN-Cache-Control": "no-store",
        "Retry-After": "60",
        Vary: "Accept",
      },
    });
  }
}
