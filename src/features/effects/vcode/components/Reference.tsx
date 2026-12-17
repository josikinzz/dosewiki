"use client";

import type { MouseEvent } from "react";
import { CitationSup, type CitationLink } from "@/features/article/components/CitationMarks.client";
import { isPlainLeftClick, scrollIntoViewRespectingMotion } from "@/utils/navigation";
import { getEffectReferenceTarget, type RawEffectCitation } from "@/lib/citationProjection";
import { msg } from "@/i18n/messages";

// One superscript per run of markers lets adjacent numbers split the space
// between them on touch screens instead of overlapping.
const TOUCH_TARGET_CLASS_NAME =
  "justify-center [@media(pointer:coarse)]:min-h-6 [@media(pointer:coarse)]:min-w-6";

interface ReferenceProps {
  to?: string | readonly string[];
  citations?: RawEffectCitation[];
}

function focusCitationRow(_citation: CitationLink, event: MouseEvent<HTMLAnchorElement>) {
  if (!isPlainLeftClick(event)) return;
  const anchorId = event.currentTarget.hash.slice(1);
  const row = anchorId ? document.getElementById(anchorId) : null;
  // A row hidden in the collapsed list is revealed by the list's own hash
  // handling, so the browser navigation goes ahead.
  if (!row) return;
  event.preventDefault();

  const hash = `#${anchorId}`;
  if (window.location.hash !== hash) {
    window.history.pushState(window.history.state, "", hash);
  }
  row.focus({ preventScroll: true });
  scrollIntoViewRespectingMotion(row, { block: "center" });
  row.dataset.navigationHighlight = "true";
  window.setTimeout(() => {
    delete row.dataset.navigationHighlight;
  }, 2000);
}

export function Reference({ to, citations = [] }: ReferenceProps) {
  const keys = (typeof to === "string" ? [to] : to ?? []).filter(Boolean);
  if (keys.length === 0) return null;

  const links = keys.map((key): CitationLink => {
    const target = getEffectReferenceTarget(key, citations);
    return {
      accessibleLabel: msg("Citation {{number}}"),
      href: `#${target.anchorId}`,
      label: String(target.number),
      referenceId: target.referenceId,
      title: target.label,
    };
  });

  return (
    <CitationSup
      citations={links}
      linkClassName={TOUCH_TARGET_CLASS_NAME}
      onCitationClick={focusCitationRow}
    />
  );
}
