"use client";

import { useId, useState } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/common/Icon";
import { ExpandIndicator } from "@/components/common/ExpandButton";
import type { PublicTableOfContentsItem } from "@/components/common/PublicTableOfContents";
import { useT } from "@/i18n/client";
import { ReadingLayoutToggle } from "./ReadingLayoutToggle";
import { MOVABLE_SECTION_IDS } from "./readingLayoutStore";

const loadSectionOrderList = () => import("./SectionOrderList");
const SectionOrderList = dynamic(loadSectionOrderList, { ssr: false });

export function SectionOrderFooter({
  items: sourceItems,
}: {
  items: PublicTableOfContentsItem[];
}) {
  const t = useT();
  const listId = useId();
  const titleId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const items = sourceItems.filter((item) =>
    MOVABLE_SECTION_IDS.includes(item.id),
  );
  if (items.length < 2) return null;

  return (
    <section
      className="theme-section-order"
      aria-labelledby={titleId}
      data-nosnippet
    >
      <div className="theme-section-order-head">
        <h2 id={titleId} className="theme-text-faint type-meta-label">
          {t("Section order")}
        </h2>
        <ReadingLayoutToggle placement="footer" />
      </div>
      <button
        type="button"
        className="theme-section-order-expander theme-focus-ring"
        aria-expanded={isOpen}
        aria-controls={listId}
        onPointerEnter={() => void loadSectionOrderList()}
        onFocus={() => void loadSectionOrderList()}
        onClick={() => {
          setHasOpened(true);
          setIsOpen((open) => !open);
        }}
      >
        <Icon icon="lucide:list-ordered" size={14} />
        <span>{t("Rearrange sections")}</span>
        <ExpandIndicator
          isExpanded={isOpen}
          variant="card"
          className="theme-section-order-indicator"
        />
      </button>
      <div id={listId} hidden={!isOpen}>
        <p id={`${listId}-hint`} className="sr-only">
          {t("Drag a handle to move a section. Arrow keys work too.")}
        </p>
        {hasOpened ? (
          <SectionOrderList
            items={items}
            listId={listId}
            onAnnounce={setAnnouncement}
          />
        ) : null}
      </div>
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
    </section>
  );
}
