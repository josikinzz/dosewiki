// Pure builder for /llms-full.txt: one Markdown file summarising every public
// record from list data the caller already loaded (no per-record reads).

import { AGENT_MARKDOWN_DISCLAIMER, absoluteUrl, inline } from "./document";

export const LLMS_FULL_MAX_BYTES = 1_500_000;

export type LlmsFullEntry = { name: string; path: string; summary?: string | null; detail?: string | null };
export type LlmsFullSection = { heading: string; entries: LlmsFullEntry[] };

export function buildLlmsFullTxt(input: {
  siteName: string;
  description: string;
  base: string;
  locale: string;
  license: string;
  sections: LlmsFullSection[];
  maxBytes?: number;
}): string {
  const maxBytes = input.maxBytes ?? LLMS_FULL_MAX_BYTES;
  const header = [
    `# ${input.siteName} - full record index`,
    "",
    `> ${input.description}`,
    `> ${AGENT_MARKDOWN_DISCLAIMER}.`,
    "",
    `Locale: ${input.locale}. License: ${input.license}.`,
    `Each entry links its Markdown view (append .md to any record URL). The guide is ${absoluteUrl(input.base, "/llms.txt")}; the read-only JSON API is https://dose.wiki/api/v1.`,
    "",
  ].join("\n");
  const encoder = new TextEncoder();
  let size = encoder.encode(header).length;
  const parts = [header];
  let truncated = false;

  outer: for (const section of input.sections) {
    if (section.entries.length === 0) continue;
    const heading = `\n## ${section.heading} (${section.entries.length})\n\n`;
    size += encoder.encode(heading).length;
    parts.push(heading);
    for (const entry of section.entries) {
      const summary = inline(entry.summary ?? "");
      const detail = entry.detail ? ` (${inline(entry.detail)})` : "";
      const line = `- [${inline(entry.name)}](${absoluteUrl(input.base, `${entry.path}.md`)})${detail}${summary ? `: ${summary}` : ""}\n`;
      const bytes = encoder.encode(line).length;
      if (size + bytes > maxBytes) {
        truncated = true;
        break outer;
      }
      size += bytes;
      parts.push(line);
    }
  }
  if (truncated) {
    parts.push(`\n[Truncated at ${maxBytes} bytes. Use the per-index Markdown views (${absoluteUrl(input.base, "/substances.md")}, ${absoluteUrl(input.base, "/effects.md")}) or the JSON API for the rest.]\n`);
  }
  return parts.join("");
}
