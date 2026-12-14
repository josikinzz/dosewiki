import { flattenVCodeHeadingText } from "./vcode/headings";
import type { VCodeContent, VCodeNode } from "./vcode/types";

type VCodeChild = string | VCodeNode;

const LEVEL_LABEL_PATTERN = /^\s*level\s*\d+\b/i;
const LEVELS_MENTION_PATTERN = /\blevels?\b/i;
const MIN_LEVEL_SEQUENCE = 3;

const BLOCK_NODE_NAMES = new Set([
  "audio-player",
  "captioned-image",
  "columns",
  "headered-textbox",
  "hr",
  "ol",
  "panel",
  "quote",
  "separated-textbox",
  "subarticle",
  "toc",
  "ul",
  "youtube-embed",
]);

function isBlank(node: VCodeChild) {
  return typeof node === "string" && node.trim() === "";
}

function isLevelBox(node: VCodeChild): node is VCodeNode {
  return (
    typeof node !== "string" &&
    node?.name === "headered-textbox" &&
    LEVEL_LABEL_PATTERN.test(node.properties?.label ?? "")
  );
}

function isBlockNode(node: VCodeChild) {
  return typeof node !== "string" && BLOCK_NODE_NAMES.has(node?.name);
}

function textOf(node: VCodeChild): string {
  if (typeof node === "string") return node;
  if (node.name === "markdown") return node.properties?.text ?? "";
  return flattenVCodeHeadingText(node.children);
}

function asNodeList(content: VCodeContent): VCodeChild[] {
  return Array.isArray(content) ? content : [content];
}

function findLevelSequenceStart(nodes: VCodeChild[]): number {
  for (let start = 0; start < nodes.length; start += 1) {
    if (!isLevelBox(nodes[start])) continue;
    let count = 0;
    for (let index = start; index < nodes.length && count < MIN_LEVEL_SEQUENCE; index += 1) {
      if (isLevelBox(nodes[index])) count += 1;
      else if (!isBlank(nodes[index])) break;
    }
    if (count >= MIN_LEVEL_SEQUENCE) return start;
  }
  return -1;
}

export interface IntensityLevelsSplit {
  before: VCodeChild[];
  levels: VCodeChild[];
}

/**
 * Finds a run of "Level N" boxes in an effect description and splits the
 * description so the run, with the sentence that introduces it, can sit under
 * its own heading. Returns null when there is no run of levels.
 */
export function splitIntensityLevels(content: VCodeContent | null | undefined): IntensityLevelsSplit | null {
  if (content == null || typeof content === "string") return null;
  const nodes = asNodeList(content);
  const start = findLevelSequenceStart(nodes);
  if (start < 0) return null;

  let introIndex = start - 1;
  while (introIndex >= 0 && isBlank(nodes[introIndex])) introIndex -= 1;
  const intro = nodes[introIndex];
  const before = nodes.slice(0, Math.max(introIndex, 0));
  const levels = nodes.slice(start);

  if (introIndex < 0 || isBlockNode(intro) || typeof intro === "string") {
    return { before: nodes.slice(0, start), levels };
  }

  if (intro.name === "p") {
    // The introduction is often the last sentence of a paragraph that also
    // carries an illustration. Only the text after the last block moves.
    const children = intro.children ?? [];
    let lastBlock = children.length - 1;
    while (lastBlock >= 0 && !isBlockNode(children[lastBlock])) lastBlock -= 1;
    const trailing = children.slice(lastBlock + 1);
    if (!LEVELS_MENTION_PATTERN.test(trailing.map(textOf).join(""))) {
      return { before: nodes.slice(0, start), levels };
    }
    return {
      before: lastBlock >= 0 ? [...before, { ...intro, children: children.slice(0, lastBlock + 1) }] : before,
      levels: [{ ...intro, children: trailing }, ...levels],
    };
  }

  if (intro.name === "markdown" && LEVELS_MENTION_PATTERN.test(textOf(intro))) {
    return { before, levels: [intro, ...levels] };
  }

  return { before: nodes.slice(0, start), levels };
}
