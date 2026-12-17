"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ProseDisclosure } from "@/components/common/ExpandButton";
import { useT } from "@/i18n/client";

export interface SubstanceIntroExtraBlock {
  content: ReactNode;
  isBlock?: boolean;
}

export interface SubstanceIntroDetailsProps {
  lead: ReactNode;
  continuation?: ReactNode;
  extraParagraphs?: SubstanceIntroExtraBlock[];
  paragraphClassName: string;
}

export function SubstanceIntroDetails({
  lead,
  continuation,
  extraParagraphs = [],
  paragraphClassName,
}: SubstanceIntroDetailsProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef(false);

  const hasContinuation = continuation != null && continuation !== false;
  const hasExtraParagraphs = extraParagraphs.length > 0;
  const controlsWrapper = hasContinuation && hasExtraParagraphs;

  useEffect(() => {
    if (!restoreFocusRef.current) return;
    restoreFocusRef.current = false;
    const button = rootRef.current?.querySelector<HTMLButtonElement>(
      ".theme-prose-disclosure button",
    );
    if (button && document.activeElement !== button) {
      button.focus();
    }
  }, [open]);

  function handleToggle() {
    restoreFocusRef.current = true;
    setOpen((prev) => !prev);
  }

  const disclosure = (
    <ProseDisclosure
      isExpanded={open}
      onToggle={handleToggle}
      ariaControls={detailsId}
      ariaLabel={open ? t("Hide class details") : t("More about this class")}
    />
  );

  const showDisclosureInFirstParagraph = !hasExtraParagraphs || !open;

  return (
    <div
      ref={rootRef}
      id={controlsWrapper ? detailsId : undefined}
      className={open ? "substance-intro-body text-start" : "substance-intro-body"}
      data-expanded={open ? "true" : "false"}
    >
      <p className={paragraphClassName}>
        {lead}
        {hasContinuation && (
          <span
            id={!hasExtraParagraphs ? detailsId : undefined}
            hidden={!open}
          >
            {" "}
            {continuation}
          </span>
        )}
        {showDisclosureInFirstParagraph && disclosure}
      </p>
      {hasExtraParagraphs && (
        <div
          id={!hasContinuation ? detailsId : undefined}
          hidden={!open}
          className="mt-2 space-y-2"
        >
          {extraParagraphs.map((block, index) => {
            const isLast = index === extraParagraphs.length - 1;
            const trailingDisclosure = open && isLast ? disclosure : null;
            if (block.isBlock) {
              return (
                <div key={index}>
                  {block.content}
                  {trailingDisclosure}
                </div>
              );
            }
            return (
              <p key={index} className={paragraphClassName}>
                {block.content}
                {trailingDisclosure}
              </p>
            );
          })}
        </div>
      )}
    </div>
  );
}
