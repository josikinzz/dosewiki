import type { CSSProperties } from "react";

const DEFAULT_SIZE = 14;

/** Paint, stroke and pivots live in utilities-theme.css so the many copies on a page stay small. */
export function DisclosureGlyph({
  isExpanded,
  size = DEFAULT_SIZE,
}: {
  isExpanded?: boolean;
  size?: number;
}) {
  const style: CSSProperties = { width: size * 2, height: size };
  if (size !== DEFAULT_SIZE) (style as Record<string, string | number>)["--disclosure-size"] = `${size}px`;
  return (
    <svg
      aria-hidden="true"
      data-state={isExpanded === undefined ? undefined : isExpanded ? "open" : "closed"}
      viewBox="0 0 48 24"
      className="disclosure-glyph"
      style={style}
    >
      <circle cx="4.5" cy="12" r="2.25" />
      <circle cx="12" cy="12" r="2.25" />
      <circle cx="19.5" cy="12" r="2.25" />
      <g data-disclosure-chevron="">
        <path d="M29 12h7.5" />
        <path d="M36.5 12H44" />
      </g>
    </svg>
  );
}
