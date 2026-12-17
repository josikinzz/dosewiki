"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { ProseDisclosure } from "@/components/common/ExpandButton";
import { useT, useUiLocale } from "@/i18n/client";
import { useEditSlots } from "../../EditSlots";
import { useArticleEdit } from "../../editing";

export function EffectNoteClamp({
  subject,
  children: text,
}: {
  subject: string;
  children: string;
}) {
  const t = useT();
  const locale = useUiLocale();
  const reader = useEditSlots();
  const editing = useArticleEdit() !== null || !!reader?.field;
  const panelId = useId();
  const bodyRef = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [boundary, setBoundary] = useState(0);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body || editing || typeof Intl.Segmenter === "undefined") return;
    const first = new Intl.Segmenter(locale, { granularity: "sentence" })
      .segment(text)
      .containing(0);
    const end = first?.segment.trimEnd().length ?? 0;

    function measure() {
      if (!body) return;
      const style = getComputedStyle(body);
      const lines = Number(style.getPropertyValue("--note-lines"));
      if (!lines || !end || !text.slice(end).trim()) {
        setBoundary(0);
        return;
      }
      // Measure the original paragraph, including the hidden continuation,
      // without the button. Opening it must never change its own eligibility.
      body.setAttribute("data-measuring", "");
      const height = body.offsetHeight;
      body.removeAttribute("data-measuring");
      setBoundary(height > parseFloat(style.lineHeight) * lines + 1 ? end : 0);
    }

    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    return () => observer.disconnect();
  }, [text, locale, editing]);

  const canFold = !editing && boundary > 0;
  return (
    <p
      ref={bodyRef}
      className="theme-effect-note theme-text-muted text-sm leading-relaxed"
    >
      {canFold ? text.slice(0, boundary) : text}
      {canFold && (
        <>
          <span id={panelId} aria-hidden={!expanded}>
            {text.slice(boundary)}
          </span>
          <ProseDisclosure
            isExpanded={expanded}
            ariaControls={panelId}
            ariaLabel={
              expanded
                ? t("Collapse {{label}} notes", { label: t(subject) })
                : t("Expand {{label}} notes", { label: t(subject) })
            }
            onToggle={() => setExpanded((value) => !value)}
          />
        </>
      )}
    </p>
  );
}
