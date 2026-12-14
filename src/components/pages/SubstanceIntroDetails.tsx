"use client";

import { useId, useState, type ReactNode } from "react";
import { ExpandButton } from "@/components/common/ExpandButton";
import { useT } from "@/i18n/client";

export function SubstanceIntroDetails({ children }: { children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const id = useId();

  return (
    <>
      <ExpandButton
        variant="inline"
        className="theme-accent-emphasis ms-1 align-middle"
        isExpanded={open}
        onToggle={() => setOpen(!open)}
        ariaControls={id}
        ariaLabel={open ? t("Hide class details") : t("More about this class")}
      />
      <div id={id} hidden={!open} className="mt-2 text-start">
        {children}
      </div>
    </>
  );
}
