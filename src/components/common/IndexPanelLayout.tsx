import { Children, type CSSProperties, type ReactNode, type Ref } from "react";
import {
  INDEX_PANEL_COLUMN_GATE_ATTRIBUTE,
  INDEX_PANEL_COLUMN_GATE_CSS,
  INDEX_PANEL_COLUMN_WIDTH,
  INDEX_PANEL_SMALL_GAP,
  INDEX_PANEL_LARGE_GAP,
  type IndexPanelColumnGate,
} from "./indexPanelColumns";

const INDEX_PANEL_GAP_CLASS_NAME =
  "[--index-panel-gap:var(--index-panel-small-gap)] lg:[--index-panel-gap:var(--index-panel-large-gap)] gap-[var(--index-panel-gap)]";
const INDEX_PANEL_STYLE = {
  "--index-panel-column-width": `${INDEX_PANEL_COLUMN_WIDTH}px`,
  "--index-panel-small-gap": `${INDEX_PANEL_SMALL_GAP}px`,
  "--index-panel-large-gap": `${INDEX_PANEL_LARGE_GAP}px`,
} as CSSProperties;
const INDEX_PANEL_SPACING_CLASS_NAME = "mx-auto w-full min-w-0 px-4 max-[639px]:px-0";

function spacingClassName(padded: boolean) {
  return padded ? INDEX_PANEL_SPACING_CLASS_NAME : "w-full min-w-0";
}

interface IndexPanelMasonryProps {
  children: ReactNode;
  padded?: boolean;
  /** "start" lines the panels up with left-aligned prose and lets them fill its width. */
  align?: "center" | "start";
}

const INDEX_PANEL_START_MAX_WIDTH = "28rem";

export function IndexPanelMasonry({ children, padded = true, align = "center" }: IndexPanelMasonryProps) {
  const style = align === "start" ? {
    ...INDEX_PANEL_STYLE,
    "--index-panel-items": Math.max(Children.count(children), 1),
    maxWidth: `calc(var(--index-panel-items) * (${INDEX_PANEL_START_MAX_WIDTH} + var(--index-panel-gap)) - var(--index-panel-gap))`,
  } as CSSProperties : {
    ...INDEX_PANEL_STYLE,
    "--index-panel-items": Math.max(Children.count(children), 1),
    width: "min(100%, max(var(--index-panel-column-width), calc(round(down, calc(100% + var(--index-panel-gap)), calc(var(--index-panel-column-width) + var(--index-panel-gap))) - var(--index-panel-gap))))",
    maxWidth: "calc(var(--index-panel-items) * (var(--index-panel-column-width) + var(--index-panel-gap)) - var(--index-panel-gap))",
  } as CSSProperties;

  return (
    <div className={spacingClassName(padded)}>
      <div
        className={`${align === "start" ? "w-full" : "mx-auto"} columns-[var(--index-panel-column-width)] max-[639px]:w-full! max-[639px]:max-w-none! max-[639px]:columns-1 ${INDEX_PANEL_GAP_CLASS_NAME}`}
        style={style}
      >
        {children}
      </div>
    </div>
  );
}

interface IndexPanelGridProps {
  children: ReactNode;
  columns: number;
  gate?: IndexPanelColumnGate | null;
  padded?: boolean;
  /** "start" lines the panels up with left-aligned prose and lets them fill its width. */
  align?: "center" | "start";
  ref?: Ref<HTMLDivElement>;
  /** Lets a lone panel widen to a reading measure instead of one 320px column. */
  widenSingle?: boolean;
}

const INDEX_PANEL_COLUMNS_CLASS_NAME =
  "grid-cols-[repeat(var(--index-panel-columns),minmax(0,var(--index-panel-column-width)))] max-[639px]:grid-cols-[minmax(0,1fr)]";
const INDEX_PANEL_START_COLUMNS_CLASS_NAME =
  "grid-cols-[repeat(var(--index-panel-columns),minmax(0,var(--index-panel-start-max-width)))] max-[639px]:grid-cols-[minmax(0,1fr)]";
const INDEX_PANEL_SINGLE_WIDE_CLASS_NAME = "grid-cols-[minmax(0,42rem)]";

export function IndexPanelGrid({ children, columns, gate = null, padded = true, align = "center", ref, widenSingle = false }: IndexPanelGridProps) {
  const style = {
    ...INDEX_PANEL_STYLE,
    "--index-panel-columns": Math.max(columns, 1),
    "--index-panel-start-max-width": INDEX_PANEL_START_MAX_WIDTH,
  } as CSSProperties;

  const columnsClassName = align === "start"
    ? INDEX_PANEL_START_COLUMNS_CLASS_NAME
    : widenSingle && columns <= 1 ? INDEX_PANEL_SINGLE_WIDE_CLASS_NAME : INDEX_PANEL_COLUMNS_CLASS_NAME;

  return (
    <>
      {gate !== null ? (
        <style href="index-panel-column-gate" precedence="default">
          {INDEX_PANEL_COLUMN_GATE_CSS}
        </style>
      ) : null}
      <div
        ref={ref}
        className={`${spacingClassName(padded)} grid items-start ${align === "start" ? "justify-start" : "justify-center"} ${columnsClassName} ${INDEX_PANEL_GAP_CLASS_NAME} transition-opacity motion-reduce:transition-none`}
        style={style}
        {...(gate !== null ? { [INDEX_PANEL_COLUMN_GATE_ATTRIBUTE]: gate } : null)}
      >
        {children}
      </div>
    </>
  );
}

export const INDEX_PANEL_STACK_CLASS_NAME = "flex min-w-0 flex-col gap-5 lg:gap-6";
export const INDEX_PANEL_MASONRY_ITEM_CLASS_NAME = "mb-5 break-inside-avoid lg:mb-6";
