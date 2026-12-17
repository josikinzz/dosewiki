// Converts Effect Index vcode markup (effect and article bodies) to Markdown.

import { normalizeVCodeContent } from "../../src/features/effects/vcode/normalize";
import type { VCodeContent, VCodeNode } from "../../src/features/effects/vcode/types";
import { getEffectReferenceTarget, type RawEffectCitation } from "../../src/lib/citationProjection";

type Context = { citations: RawEffectCitation[]; origin: string; listDepth: number };

const HEADING_LEVEL: Record<string, number> = { h1: 2, h2: 3, h3: 4, h4: 5 };

function block(text: string): string {
  const trimmed = text.trim();
  return trimmed ? `\n\n${trimmed}\n\n` : "";
}

function safeUrl(value: string | undefined, origin: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, origin);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function children(node: VCodeNode, context: Context): string {
  return node.children.map((child) => render(child, context)).join("");
}

function inlineText(node: VCodeNode, context: Context): string {
  return children(node, context).replace(/\s+/g, " ").trim();
}

function renderNode(node: VCodeNode, context: Context): string {
  const name = node.name.toLowerCase();
  const level = HEADING_LEVEL[name];
  if (level) return block(`${"#".repeat(level)} ${inlineText(node, context)}`);
  switch (name) {
    case "p":
      return block(children(node, context));
    case "b": {
      const text = inlineText(node, context);
      return text ? `**${text}**` : "";
    }
    case "i": {
      const text = inlineText(node, context);
      return text ? `*${text}*` : "";
    }
    case "s": {
      const text = inlineText(node, context);
      return text ? `~~${text}~~` : "";
    }
    case "u":
    case "sup":
      return children(node, context);
    case "br":
      return "  \n";
    case "hr":
      return block("---");
    case "toc":
      return "";
    case "ul":
    case "ol": {
      const items = node.children.filter((child): child is VCodeNode => typeof child !== "string" && child.name === "li");
      const indent = "  ".repeat(context.listDepth);
      const nested = { ...context, listDepth: context.listDepth + 1 };
      return block(items
        .map((item, index) => `${indent}${name === "ol" ? `${index + 1}.` : "-"} ${children(item, nested).trim().replace(/\n{2,}/g, "\n")}`)
        .join("\n"));
    }
    case "li":
      return `- ${children(node, context).trim()}\n`;
    case "int-link":
    case "ext-link": {
      const text = inlineText(node, context);
      const url = safeUrl(node.properties.to, context.origin);
      if (!url) return text;
      return `[${text || url}](${url})`;
    }
    case "ref": {
      const keys = (node.properties.to ?? "").split(",").map((key) => key.trim()).filter(Boolean);
      return keys.map((key) => `[${getEffectReferenceTarget(key, context.citations).number}]`).join("");
    }
    case "quote": {
      const body = children(node, context).trim().split("\n").map((line) => `> ${line}`.trimEnd()).join("\n");
      const by = [node.properties.author, node.properties.source].filter(Boolean).join(", ");
      return block(by ? `${body}\n>\n> — ${by}` : body);
    }
    case "headered-textbox": {
      const title = [node.properties.label, node.properties.header].filter(Boolean).join(": ");
      return block(`${title ? `**${title}**\n\n` : ""}${children(node, context)}`);
    }
    case "separated-textbox": {
      const left = node.properties.leftHeader || node.properties.a;
      const right = node.properties.rightHeader || node.properties.b;
      const title = [left, right].filter(Boolean).join(" / ");
      return block(`${title ? `**${title}**\n\n` : ""}${children(node, context)}`);
    }
    case "subarticle": {
      const title = node.properties.title?.trim();
      return block(`${title ? `### ${title}\n\n` : ""}${children(node, context)}`);
    }
    case "markdown":
      return block(node.properties.text ?? "");
    case "captioned-image": {
      const caption = node.properties.caption || node.properties.title;
      const url = safeUrl(node.properties.src, context.origin);
      return url ? block(`![${(caption ?? "").replace(/[[\]]/g, "")}](${url})`) : "";
    }
    case "audio-player": {
      const url = safeUrl(node.properties.resource || node.properties.src, context.origin);
      const title = node.properties.title || "Audio";
      return url ? block(`[${title}](${url})`) : "";
    }
    case "youtube-embed": {
      const id = node.properties.src;
      return id ? block(`[${node.properties.title || "YouTube video"}](https://www.youtube.com/watch?v=${encodeURIComponent(id)})`) : "";
    }
    default:
      return children(node, context);
  }
}

function render(content: VCodeContent | undefined, context: Context): string {
  if (content === undefined || content === null) return "";
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((child) => render(child, context)).join("");
  return renderNode(content, context);
}

export function vcodeToMarkdown(input: {
  ast?: unknown;
  raw?: string;
  citations?: RawEffectCitation[];
  origin: string;
}): string {
  const content = normalizeVCodeContent(input.ast, input.raw);
  return render(content, { citations: input.citations ?? [], origin: input.origin, listDepth: 0 })
    .replace(/\n[ \t]+\n/g, "\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
