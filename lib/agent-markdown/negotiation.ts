// Pure HTTP negotiation helpers shared by middleware and route handlers.
// Keep this module free of server-only imports: middleware bundles it.

type MediaRange = { type: string; subtype: string; q: number };

function parseQ(params: string[]): number {
  for (const param of params) {
    const [key, value] = param.split("=").map((part) => part.trim());
    if (key === "q") {
      const q = Number.parseFloat(value ?? "");
      return Number.isFinite(q) ? Math.min(Math.max(q, 0), 1) : 0;
    }
  }
  return 1;
}

function parseAccept(accept: string): MediaRange[] {
  return accept.split(",").flatMap((part) => {
    const [range, ...params] = part.trim().toLowerCase().split(";");
    const [type, subtype] = (range ?? "").trim().split("/");
    if (!type || !subtype) return [];
    return [{ type, subtype, q: parseQ(params) }];
  });
}

// RFC 9110 12.5.1: the most specific matching range sets the quality.
function qualityFor(ranges: MediaRange[], type: string, subtype: string): number {
  let best: { specificity: number; q: number } | null = null;
  for (const range of ranges) {
    const specificity = range.type === type && range.subtype === subtype
      ? 2
      : range.type === type && range.subtype === "*"
        ? 1
        : range.type === "*" && range.subtype === "*"
          ? 0
          : -1;
    if (specificity < 0) continue;
    if (!best || specificity > best.specificity) best = { specificity, q: range.q };
  }
  return best?.q ?? 0;
}

// True only when the client names text/markdown and rates it above
// text/html. A browser's `text/html,...,*/*;q=0.8` never qualifies.
export function prefersMarkdown(accept: string | null | undefined): boolean {
  if (!accept || !accept.toLowerCase().includes("text/markdown")) return false;
  const ranges = parseAccept(accept);
  const markdown = ranges.find((range) => range.type === "text" && range.subtype === "markdown");
  if (!markdown || markdown.q <= 0) return false;
  return markdown.q > qualityFor(ranges, "text", "html");
}

// True when Accept-Encoding lists gzip (or *) with a non-zero q-value.
export function acceptsGzip(acceptEncoding: string | null | undefined): boolean {
  if (!acceptEncoding) return false;
  let wildcard: boolean | null = null;
  for (const part of acceptEncoding.split(",")) {
    const [coding, ...params] = part.trim().toLowerCase().split(";");
    const accepted = parseQ(params) > 0;
    if (coding.trim() === "gzip" || coding.trim() === "x-gzip") return accepted;
    if (coding.trim() === "*") wildcard = accepted;
  }
  return wildcard === true;
}
