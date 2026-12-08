"use client";

import { memo } from "react";
import {
  PublicTableOfContents,
  type PublicTableOfContentsItem,
} from "@/components/common/PublicTableOfContents";
import { PublicTocStrip } from "@/components/common/PublicTocStrip";
import {
  MOVABLE_SECTION_IDS,
  moveSection,
  orderForReadingLayout,
  useReadingLayoutState,
} from "@/features/reading-layout/readingLayoutStore";

export interface TableOfContentsSectionProps {
  items: PublicTableOfContentsItem[];
  variant?: "panel" | "bare" | "strip";
  className?: string;
}

export const TableOfContentsSection = memo(function TableOfContentsSection({
  items: sourceItems,
  variant,
  className,
}: TableOfContentsSectionProps) {
  const { order } = useReadingLayoutState();
  const items = orderForReadingLayout(sourceItems, order);
  if (items.length === 0) return null;

  if (variant === "strip") {
    return <PublicTocStrip items={items} className={className} />;
  }

  return (
    <PublicTableOfContents
      items={items}
      variant={variant}
      className={className}
      movableIds={MOVABLE_SECTION_IDS}
      onMoveItem={moveSection}
    />
  );
});
