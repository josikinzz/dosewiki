// Pure Markdown document assembly: YAML front matter, escaping, licensing.

import type { SiteFlavorConfig } from "../../src/config/siteFlavor";

export const AGENT_MARKDOWN_DISCLAIMER = "Educational harm-reduction information, not medical advice";

export type MarkdownTranslation = {
  status: "human_reviewed" | "machine_translated" | "untranslated";
  segments: {
    total: number;
    human_reviewed: number;
    human_needs_recheck: number;
    machine_translated: number;
    untranslated: number;
  };
  reviewed_at: string | null;
};

export type MarkdownDocumentMeta = {
  title: string;
  canonical: string;
  englishUrl: string;
  locale: string;
  translation: MarkdownTranslation | null;
  apiUrl: string | null;
  license: string;
  type: string;
};

export function siteLicense(config: Pick<SiteFlavorConfig, "flavor" | "footer" | "defaultSiteUrl">): string {
  if (config.flavor === "effectindex") {
    const { linkLabel, linkHref } = config.footer.licence;
    return `${linkLabel} (${linkHref})`;
  }
  return `Mixed: CC0 for ${new URL(config.defaultSiteUrl).host}-authored writing, MIT for code, third-party material on its own terms. See ${new URL("/docs/license", config.defaultSiteUrl).toString()}`;
}

function yamlString(value: string): string {
  return JSON.stringify(value);
}

export function frontMatter(meta: MarkdownDocumentMeta): string {
  const lines = [
    "---",
    `title: ${yamlString(meta.title)}`,
    `type: ${meta.type}`,
    `canonical: ${yamlString(meta.canonical)}`,
    `english_url: ${yamlString(meta.englishUrl)}`,
    `locale: ${yamlString(meta.locale)}`,
  ];
  if (meta.translation) {
    const { status, segments, reviewed_at } = meta.translation;
    lines.push(
      "translation:",
      `  status: ${status}`,
      "  segments:",
      ...Object.entries(segments).map(([key, value]) => `    ${key}: ${value}`),
      `  reviewed_at: ${reviewed_at === null ? "null" : yamlString(reviewed_at)}`,
    );
  } else if (meta.locale !== "en") {
    lines.push("translation:", "  status: untranslated");
  }
  lines.push(
    `api_url: ${meta.apiUrl === null ? "null" : yamlString(meta.apiUrl)}`,
    `license: ${yamlString(meta.license)}`,
    `disclaimer: ${yamlString(AGENT_MARKDOWN_DISCLAIMER)}`,
    "---",
  );
  return lines.join("\n");
}

// Collapses whitespace and neutralises characters that would start Markdown
// structure inside an inline value (table pipes, line breaks).
export function inline(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
}

export function paragraph(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function table(headers: string[], rows: string[][]): string {
  if (rows.length === 0) return "";
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map(inline).join(" | ")} |`),
  ].join("\n");
}

export function bulletList(items: Array<string | null | undefined | false>): string {
  return items.filter((item): item is string => Boolean(item && item.trim())).map((item) => `- ${item.trim()}`).join("\n");
}

export type MarkdownSection = { heading: string; body: string; level?: 2 | 3 };

export function sections(parts: MarkdownSection[]): string {
  return parts
    .filter((part) => part.body.trim())
    .map((part) => `${"#".repeat(part.level ?? 2)} ${part.heading}\n\n${part.body.trim()}`)
    .join("\n\n");
}

export function numberedCitations(items: Array<{ number: number | string; text: string; url?: string | null }>): string {
  return items
    .map((item) => {
      const url = item.url && /^https?:\/\//i.test(item.url) ? ` <${item.url}>` : "";
      return `${item.number}. ${inline(item.text)}${url}`;
    })
    .join("\n");
}

export function renderMarkdownDocument(meta: MarkdownDocumentMeta, body: string): string {
  return `${frontMatter(meta)}\n\n# ${inline(meta.title)}\n\n> ${AGENT_MARKDOWN_DISCLAIMER}.\n\n${body.trim()}\n`;
}

// Joins a site base (origin, or origin plus a reader prefix such as
// https://dose.wiki/read/ar) with an absolute page path.
export function absoluteUrl(base: string, pathname: string): string {
  if (/^https?:\/\//i.test(pathname)) return pathname;
  const trimmed = base.replace(/\/+$/, "");
  return new URL(`${trimmed}${pathname.startsWith("/") ? pathname : `/${pathname}`}`).toString();
}
