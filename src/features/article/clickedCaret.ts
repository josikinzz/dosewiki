import type { MouseEvent } from "react";

// Use the clicked text run as an anchor. Formatting and citation markers can
// give the rendered paragraph different offsets from the editable wording.
export function clickedCaret(event: MouseEvent<HTMLElement>, text: string) {
  if (!event.detail) return null;
  const { clientX: x, clientY: y, currentTarget } = event;
  const caret = document.caretPositionFromPoint?.(x, y);
  const range = caret ? null : document.caretRangeFromPoint?.(x, y);
  const node = caret?.offsetNode ?? range?.startContainer;
  if (!node || node.nodeType !== Node.TEXT_NODE || !currentTarget.contains(node)) return null;
  const offset = caret?.offset ?? range?.startOffset ?? 0;
  const run = node.textContent ?? "";
  const prefix = document.createRange();
  prefix.setStart(currentTarget, 0);
  prefix.setEnd(node, offset);
  const position = prefix.toString().length;
  if (text.startsWith(run, position - offset)) return position;
  const match = text.indexOf(run);
  return match >= 0 && match === text.lastIndexOf(run) ? match + offset : null;
}
