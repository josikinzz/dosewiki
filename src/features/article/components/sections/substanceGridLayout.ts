import type { DosageCategoryGroup } from "@/data/builders/library";
import { SHOW_RETURN_AFTER_ROWS } from "@/components/common/indexCardRules";
import { INDEX_PANEL_LARGE_GAP } from "@/components/common/indexPanelColumns";

function listChrome(group: DosageCategoryGroup) {
  const sections = group.sections?.filter((section) => section.drugs.length) ?? [];
  const headings = sections.filter((section) => section.name).length;
  const footer = group.drugs.length >= SHOW_RETURN_AFTER_ROWS ? 44 : 0;
  // Gap below header, subheadings, gaps between sections, and return control.
  return 12 + headings * 24 + Math.max(0, sections.length - 1) * 20 + footer;
}

export function reservedCardHeight(group: DosageCategoryGroup, expanded: boolean) {
  // Match IndexCard's padding, border and single-row header. The browser
  // replaces this estimate with the real measurement once a card has painted.
  const header = 74;
  if (!expanded) return `auto ${header}px`;
  const fixed = header + listChrome(group);
  const headings = group.sections?.filter((section) => section.name && section.drugs.length).length ?? 0;
  const extra = headings ? ` + ${headings} * max(0px, var(--substance-row-min, 0px) - 20px)` : "";
  const row = "max(var(--substance-row-min, 0px), calc(1.5 * var(--text-sm) + 1rem))";
  return `auto calc(${fixed}px${extra} + ${group.drugs.length} * (${row} + 2px))`;
}

// Split the editorial sequence into contiguous columns. Minimizing the sum
// of squared heights balances the stacks without moving cards on expansion.
export function balanceSubstanceColumns(
  groups: readonly DosageCategoryGroup[],
  columnCount: number,
): Map<number, DosageCategoryGroup[]> {
  const count = Math.min(groups.length, columnCount);
  const heights = [0];
  for (const group of groups) {
    const height = 74 + listChrome(group) + group.drugs.length * 39;
    heights.push(heights[heights.length - 1] + height + INDEX_PANEL_LARGE_GAP);
  }

  // A cell records the cheapest way to place the first 'end' groups and
  // where the last column in that arrangement begins.
  const best = Array.from({ length: count + 1 }, () =>
    Array.from({ length: groups.length + 1 }, () => ({ cost: Infinity, start: 0 })),
  );
  best[0][0].cost = 0;
  for (let columns = 1; columns <= count; columns++) {
    for (let end = columns; end <= groups.length; end++) {
      for (let start = columns - 1; start < end; start++) {
        const cost = best[columns - 1][start].cost + (heights[end] - heights[start]) ** 2;
        if (cost < best[columns][end].cost) best[columns][end] = { cost, start };
      }
    }
  }

  const stacks: DosageCategoryGroup[][] = [];
  let end = groups.length;
  for (let columns = count; columns > 0; columns--) {
    const { start } = best[columns][end];
    stacks[columns - 1] = groups.slice(start, end);
    end = start;
  }
  return new Map(stacks.entries());
}
