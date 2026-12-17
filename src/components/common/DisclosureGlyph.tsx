import type { CSSProperties } from "react";

const DEFAULT_SIZE = 14;

/** One empty span per disclosure: utilities-theme.css paints the dots and both chevron arms. */
export function DisclosureGlyph({
  isExpanded,
  size = DEFAULT_SIZE,
}: {
  isExpanded?: boolean;
  size?: number;
}) {
  const style =
    size === DEFAULT_SIZE ? undefined : ({ "--disclosure-size": `${size}px` } as CSSProperties);
  return (
    <span
      aria-hidden="true"
      data-state={isExpanded === undefined ? undefined : isExpanded ? "open" : "closed"}
      className="disclosure-glyph"
      style={style}
    />
  );
}
