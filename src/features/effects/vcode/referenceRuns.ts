import type { VCodeNode } from "./types";

export const REFERENCE_RUN_NODE = "ref-run";

function isReference(node: string | VCodeNode): node is VCodeNode {
  return typeof node !== "string" && node?.name === "ref";
}

/**
 * Joins consecutive `[ref]` nodes into one run so they render inside a single
 * superscript. Whitespace between two markers is dropped, as in "[1][2]", and
 * so is the space before a marker, so it stays with the words it supports.
 */
export function groupAdjacentReferences(
  children: readonly (string | VCodeNode)[],
): (string | VCodeNode)[] {
  const grouped: (string | VCodeNode)[] = [];
  let run: VCodeNode[] = [];
  let trailingSpace: string[] = [];

  const flush = () => {
    if (run.length > 0) {
      grouped.push(
        run.length === 1 ? run[0] : { name: REFERENCE_RUN_NODE, properties: {}, children: run },
      );
    }
    grouped.push(...trailingSpace);
    run = [];
    trailingSpace = [];
  };

  for (const child of children) {
    if (isReference(child)) {
      trailingSpace = [];
      const before = grouped.length - 1;
      const text = grouped[before];
      if (run.length === 0 && typeof text === "string") grouped[before] = text.trimEnd();
      run.push(child);
    } else if (run.length > 0 && typeof child === "string" && child.trim() === "") {
      trailingSpace.push(child);
    } else {
      flush();
      grouped.push(child);
    }
  }
  flush();
  return grouped;
}
