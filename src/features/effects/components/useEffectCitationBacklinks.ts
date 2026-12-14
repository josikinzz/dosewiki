"use client";

import { useEffect, useState } from "react";
import type { CitationBacklink } from "@/components/common/ReferenceList";

const MARKER_SELECTOR = "a.theme-citation-marker[data-reference-id]";

function citationUseId(referenceId: string, occurrence: number) {
  const key = referenceId.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "reference";
  return `cite-use-${key}-${occurrence + 1}`;
}

function containsMarker(node: Node) {
  return node instanceof Element && (node.matches(MARKER_SELECTOR) || node.querySelector(MARKER_SELECTOR) !== null);
}

function sameBacklinks(left: Record<string, CitationBacklink[]>, right: Record<string, CitationBacklink[]>) {
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => right[key]?.map((link) => link.href).join() === left[key].map((link) => link.href).join())
  );
}

/**
 * Gives every inline marker of a cited paper a stable id and returns the
 * return links for each citation row, as substance articles do. Markers that
 * render later, such as in a disclosure, are picked up when they appear.
 */
export function useEffectCitationBacklinks(sectionId: string, enabled: boolean) {
  const [backlinks, setBacklinks] = useState<Record<string, CitationBacklink[]>>({});

  useEffect(() => {
    const section = document.getElementById(sectionId);
    const root = section?.closest("main") ?? document.getElementById("main-content") ?? section?.parentElement;
    if (!enabled || !root) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      const next: Record<string, CitationBacklink[]> = Object.create(null);
      for (const marker of root.querySelectorAll<HTMLAnchorElement>(MARKER_SELECTOR)) {
        const referenceId = marker.dataset.referenceId;
        if (!referenceId || section?.contains(marker)) continue;
        const uses = (next[referenceId] ??= []);
        if (!marker.id) {
          let occurrence = uses.length;
          while (document.getElementById(citationUseId(referenceId, occurrence))) occurrence += 1;
          marker.id = citationUseId(referenceId, occurrence);
        }
        uses.push({
          href: `#${marker.id}`,
          label: String(uses.length + 1),
          occurrenceIndex: uses.length,
          referenceId,
        });
      }
      setBacklinks((previous) => (sameBacklinks(previous, next) ? previous : next));
    };

    update();
    const observer = new MutationObserver((records) => {
      const markersChanged = records.some(
        (record) =>
          !section?.contains(record.target) &&
          [...record.addedNodes, ...record.removedNodes].some(containsMarker),
      );
      if (markersChanged && !frame) frame = window.requestAnimationFrame(update);
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [sectionId, enabled]);

  return backlinks;
}
