"use client";

import type { ReactNode } from "react";
import { useMasonryRowSpans } from "./useMasonryRowSpans";

/** Keep source order for keyboard and single-column reading. Only measure
 * groups that can actually have neighboring entries. */
export function SafetyMasonry({
  count,
  children,
}: {
  count: number;
  children: ReactNode;
}) {
  const ref = useMasonryRowSpans<HTMLDivElement>(count);
  if (count === 1) return <div className="theme-safety-single">{children}</div>;

  return (
    <div ref={ref} className="theme-safety-grid theme-safety-masonry">
      {children}
    </div>
  );
}
