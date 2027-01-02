"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { ProseDisclosure } from "@/components/common/ExpandButton";
import { useT } from "@/i18n/client";
import { useEditSlots } from "../../EditSlots";
import { useArticleEdit } from "../../editing";

/** About six lines of a narrow column. The browser measures the real height. */
const LIKELY_LONG = 240;

/**
 * Where the first sentence ends, or 0. The server and every browser must agree,
 * so this avoids Intl.Segmenter, whose results vary.
 */
function firstSentenceEnd(text: string) {
  for (const match of text.matchAll(/[.!?\u061f\u0964][)\]"'\u201d\u2019]*(?=\s)|[\u3002\uff01\uff1f]/g)) {
    const end = match.index + match[0].length;
    if (/(?:^|[\s(])(?:e\.g|i\.e|cf|vs|etc|approx|ca|[A-Z])\.$/.test(text.slice(0, end))) continue;
    return end;
  }
  return 0;
}

export function EffectNoteClamp({
  subject,
  children: text,
}: {
  subject: string;
  children: string;
}) {
  const t = useT();
  const reader = useEditSlots();
  const editing = useArticleEdit() !== null || !!reader?.field;
  const panelId = useId();
  const bodyRef = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const end = firstSentenceEnd(text);
  // The server sends a long note already folded, so the page does not collapse
  // while it loads. CSS applies the guess only where notes fold at all.
  const [measured, setMeasured] = useState<number | null>(null);
  const boundary = measured ?? (text.length > LIKELY_LONG && text.slice(end).trim() ? end : 0);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body || editing) return;

    function measure() {
      if (!body) return;
      const style = getComputedStyle(body);
      const lines = Number(style.getPropertyValue("--note-lines"));
      if (!lines || !end || !text.slice(end).trim()) {
        setMeasured(0);
        return;
      }
      // Measure the original paragraph, including the hidden continuation,
      // without the button. Opening it must never change its own eligibility.
      body.setAttribute("data-measuring", "");
      const height = body.offsetHeight;
      body.removeAttribute("data-measuring");
      setMeasured(height > parseFloat(style.lineHeight) * lines + 1 ? end : 0);
    }

    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    return () => observer.disconnect();
  }, [text, end, editing]);

  const canFold = !editing && boundary > 0;
  return (
    <p
      ref={bodyRef}
      data-estimated={canFold && measured === null ? "" : undefined}
      className="theme-effect-note theme-text-muted text-sm leading-relaxed"
    >
      {canFold ? text.slice(0, boundary) : text}
      {canFold && (
        <>
          <span id={panelId} data-note-rest="" aria-hidden={measured === null ? undefined : !expanded}>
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
