export function DisclosureGlyph({
  isExpanded,
  size = 14,
}: {
  isExpanded?: boolean;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-state={isExpanded === undefined ? undefined : isExpanded ? "open" : "closed"}
      viewBox="0 0 48 24"
      className="shrink-0"
      style={{ width: size * 2, height: size }}
      fill="currentColor"
    >
      <circle cx="4.5" cy="12" r="2.25" />
      <circle cx="12" cy="12" r="2.25" />
      <circle cx="19.5" cy="12" r="2.25" />
      <g
        data-disclosure-chevron=""
        fill="none"
        stroke="currentColor"
        strokeWidth={(size * 2.6) / 24}
        strokeLinecap="round"
      >
        <path d="M29 12H36.5" style={{ transformOrigin: "32.75px 12px" }} vectorEffect="non-scaling-stroke" />
        <path d="M36.5 12H44" style={{ transformOrigin: "40.25px 12px" }} vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}
