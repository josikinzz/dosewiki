"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ExpandIndicator } from "@/components/common/ExpandButton";
import { useT } from "@/i18n/client";

export function EffectNoteClamp({ children }: { children: ReactNode }) {
  const t = useT();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body || isExpanded) return;
    const measure = () => {
      if (body.querySelector("textarea")) {
        setOverflows(false);
        return;
      }
      setOverflows(body.scrollHeight > body.clientHeight + 2);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    return () => observer.disconnect();
  }, [isExpanded, children]);

  return (
    <div className="theme-effect-note">
      <div ref={bodyRef} className="theme-effect-note-body" data-expanded={isExpanded ? "true" : undefined}>
        {children}
      </div>
      {overflows || isExpanded ? (
        <button
          type="button"
          className="theme-effect-note-toggle theme-focus-ring rounded-full"
          aria-expanded={isExpanded}
          aria-label={isExpanded ? t("Collapse description") : t("Expand description")}
          onClick={() => setIsExpanded((value) => !value)}
        >
          <ExpandIndicator isExpanded={isExpanded} variant="pill" />
        </button>
      ) : null}
    </div>
  );
}
