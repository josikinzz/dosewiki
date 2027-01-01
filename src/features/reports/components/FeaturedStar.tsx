/** The sprite star has its own `fill="none"`, which page CSS cannot reach, so the filled one is drawn here. */
export function FeaturedStar({ size, className }: { size: number; className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" className={className}>
      <path
        fill="currentColor"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="2"
        d="M12 2.3l3.25 6.1 6.75 1-4.9 5 1.1 6.9-6.2-3.2-6.2 3.2 1.1-6.9-4.9-5 6.75-1Z"
      />
    </svg>
  );
}
