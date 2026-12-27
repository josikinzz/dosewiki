"use client";

import { useEffect, useId, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useEditSlots } from "@/features/article/EditSlots";
import { ExpandButton } from "@/components/common/ExpandButton";
import { Icon } from "@/components/common/Icon";
import { NewTabHint } from "@/components/common/NewTabHint";
import { proseLinkUnderlineClassName } from "@/components/common/ProseLink";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";
import type { ProjectedCitation } from "@/lib/citationProjection";
import { isPlainLeftClick, prefersReducedMotion, scrollIntoViewRespectingMotion } from "@/utils/navigation";

export const REFERENCE_LIST_VISIBLE_LIMIT = 10;
const LARGE_REFERENCE_REVEAL_LIMIT = 20;

export type CitationBacklink = {
  href: string;
  label: string;
  occurrenceIndex: number;
  referenceId: string;
};

function revealMarker(target: HTMLAnchorElement) {
  // Follow ownership, never labels. An article can contain nested disclosures,
  // inactive route tabs, and several translated uses of the same citation.
  const panels = new Set<string>();
  for (let node = target.parentElement; node; node = node.parentElement) {
    if (node instanceof HTMLDetailsElement) node.open = true;
    if (node.id && node.matches("[hidden], [inert], [aria-hidden=true]")) {
      panels.add(node.id);
    }
  }
  if (panels.size) {
    for (const control of document.querySelectorAll<HTMLButtonElement>(
      "button[aria-controls][aria-expanded=false], button[role=tab][aria-selected=false]",
    )) {
      if (!panels.has(control.getAttribute("aria-controls") ?? "")) continue;
      if (control.getAttribute("role") === "tab") {
        // Radix tabs activate on keydown or pointer down, not synthetic click.
        control.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      } else {
        control.click();
      }
    }
  }

  // Allow the owners to commit the reveal before focusing the passage.
  window.requestAnimationFrame(() => {
    if (!target.isConnected || window.location.hash !== `#${target.id}`) return;
    target.focus({ preventScroll: true });
    scrollIntoViewRespectingMotion(target, { block: "center" });
    if (!prefersReducedMotion() && typeof target.animate === "function") {
      target.animate(
        [
          { backgroundColor: "color-mix(in srgb, var(--theme-accent) 14%, transparent)" },
          { backgroundColor: "transparent" },
        ],
        { duration: 700, easing: "ease-out" },
      );
    }
  });
}

const CITATION_MARKER_SELECTOR = "a.theme-citation-marker[data-reference-id]";

export function getCitationUseId(referenceId: string, occurrenceIndex: number) {
  const stableReferenceId = referenceId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `cite-use-${stableReferenceId || "reference"}-${occurrenceIndex + 1}`;
}

/**
 * Gives every inline citation marker outside the reference list a stable id
 * in document order, and returns how many uses each reference has. Called on
 * demand, never on every DOM change.
 */
export function assignCitationUseIds(sourceSection = document.getElementById("sources")) {
  const root =
    sourceSection?.closest("main") ??
    document.getElementById("main-content") ??
    document.body;
  const counts: Record<string, number> = Object.create(null);
  for (const link of root.querySelectorAll<HTMLAnchorElement>(CITATION_MARKER_SELECTOR)) {
    if (sourceSection?.contains(link)) continue;
    const referenceId = link.dataset.referenceId;
    if (!referenceId) continue;
    const occurrence = counts[referenceId] ?? 0;
    counts[referenceId] = occurrence + 1;
    if (link.id) continue;
    let index = occurrence;
    let id = getCitationUseId(referenceId, index);
    while (document.getElementById(id)) id = getCitationUseId(referenceId, ++index);
    link.id = id;
  }
  return counts;
}

export function scrollToReferenceUse(referenceId: string, occurrenceIndex: number, href: string) {
  assignCitationUseIds();
  const linked = document.getElementById(href.slice(1));
  const target =
    linked instanceof HTMLAnchorElement && linked.dataset.referenceId === referenceId
      ? linked
      : Array.from(document.querySelectorAll<HTMLAnchorElement>(
          CITATION_MARKER_SELECTOR,
        )).filter((marker) => marker.dataset.referenceId === referenceId)[occurrenceIndex];
  if (!target?.id) return;

  const hash = `#${target.id}`;
  if (window.location.hash !== hash) {
    window.history.pushState(window.history.state, "", hash);
  }
  revealMarker(target);
}

function ReferenceLabel({ citation }: { citation: ProjectedCitation }) {
  const slots = useEditSlots();
  const inputs = citation.referenceId && slots?.reference?.(citation.referenceId);
  const t = useT();
  const { url } = citation;
  if (inputs) return <>
    {inputs}
    {url && <a href={url} target="_blank" rel="noopener noreferrer" className={REFERENCE_LINK_CLASS_NAME}>
      {t("Open source")}<NewTabHint />
    </a>}
  </>;
  const label = citation.label || url;
  const linkMatch = url && label.match(/(https?:\/\/\S+)$/);
  const text = linkMatch ? label.slice(0, linkMatch.index).trimEnd() : label;
  const content = (
    <span className="theme-reference-label transition-colors">{text}</span>
  );

  if (!url) return content;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "theme-reference-link theme-focus-ring group/source transition-colors",
        !linkMatch && proseLinkUnderlineClassName,
      )}
    >
      {content}
      {linkMatch ? (
        <>
          {text && <br />}
          <span className="theme-accent-underline wrap-anywhere hyphens-none font-medium text-dose-accent-strong underline decoration-1 underline-offset-[0.18em] transition-colors group-hover/source:decoration-current">
            {linkMatch[0]}
          </span>
        </>
      ) : null}
      <NewTabHint />
    </a>
  );
}

function CitationUseBacklinks({
  citation,
  links,
}: {
  citation: ProjectedCitation;
  links?: CitationBacklink[];
}) {
  const t = useT();
  if (!links || links.length === 0) return null;

  const handleBacklinkClick = (
    event: ReactMouseEvent<HTMLAnchorElement>,
    link: CitationBacklink,
  ) => {
    if (!isPlainLeftClick(event)) return;
    event.preventDefault();
    scrollToReferenceUse(link.referenceId, link.occurrenceIndex, link.href);
  };

  return (
    <span
      role="group"
      className="mt-1 flex flex-wrap items-center gap-1 text-xs font-medium leading-none tabular-nums"
      aria-label={t("Uses of citation {{number}}", { number: citation.number })}
    >
      <Icon icon="lucide:arrow-up" size="1.15em" className="theme-icon-muted shrink-0" />
      {links.map((link) => (
        <a
          key={`${citation.referenceId ?? citation.anchorId}-${link.label}`}
          href={link.href}
          onClick={(event) => handleBacklinkClick(event, link)}
          className="theme-focus-ring inline-flex min-h-6 min-w-6 items-center justify-center rounded-chip hover:bg-dose-surface-muted hover:underline [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
          aria-label={t("Go to use {{label}} of citation {{number}}", { label: link.label, number: citation.number })}
        >
          <span className="theme-citation-marker theme-reference-return">{link.label}</span>
        </a>
      ))}
    </span>
  );
}

const REFERENCE_LINK_CLASS_NAME = cn(
  "theme-reference-link theme-focus-ring transition-colors",
  proseLinkUnderlineClassName,
);

export function ReferenceListItem({
  citation,
  backlinks,
  reveal = false,
}: {
  citation: ProjectedCitation;
  backlinks?: CitationBacklink[];
  reveal?: boolean;
}) {
  const t = useT();
  return (
    <li
      id={citation.anchorId}
      tabIndex={-1}
      className={cn(
        "theme-navigation-target theme-reference-item grid max-w-full scroll-mt-20 grid-cols-[2.3em_minmax(0,1fr)] gap-2",
        "text-sm leading-relaxed",
      )}
    >
      <span
        className={cn(
          "inline-flex min-h-6 min-w-6 items-center justify-center place-self-start rounded-chip px-1 text-xs font-semibold leading-none tabular-nums",
          "theme-reference-number",
          reveal && "theme-reveal-enter",
        )}
      >
        {citation.number}
      </span>
      <span className={cn("theme-reference-body min-w-0 max-w-[76ch] wrap-anywhere", reveal && "theme-reveal-enter")}>
        <ReferenceLabel citation={citation} />
        {citation.archiveUrl ? (
          <>
            {" "}
            <a
              href={citation.archiveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={REFERENCE_LINK_CLASS_NAME}
            >
              <span className="theme-reference-label transition-colors">
                {t("Archived copy")}
              </span>
              <NewTabHint />
            </a>
          </>
        ) : null}
        <CitationUseBacklinks citation={citation} links={backlinks} />
      </span>
    </li>
  );
}

export function ReferenceCitationList({
  citations,
  referenceBacklinks,
  visibleLimit = REFERENCE_LIST_VISIBLE_LIMIT,
}: {
  citations: readonly ProjectedCitation[];
  referenceBacklinks?: Record<string, CitationBacklink[]>;
  visibleLimit?: number;
}) {
  const t = useT();
  const [isExpanded, setIsExpanded] = useState(false);
  const listId = useId();
  const hiddenCount = Math.max(0, citations.length - visibleLimit);
  const isCollapsible = hiddenCount > 0;
  const hiddenAnchorIds = useMemo(
    () => new Set(citations.slice(visibleLimit).map((citation) => citation.anchorId)),
    [citations, visibleLimit],
  );
  const renderCitation = (citation: ProjectedCitation, reveal: boolean) => (
    <ReferenceListItem
      key={citation.anchorId}
      citation={citation}
      reveal={reveal}
      backlinks={citation.referenceId ? referenceBacklinks?.[citation.referenceId] : undefined}
    />
  );

  useEffect(() => {
    const followMarkerHash = () => {
      const id = window.location.hash.slice(1);
      if (!id.startsWith("cite-use-")) return;
      if (!document.getElementById(id)) assignCitationUseIds();
      const marker = document.getElementById(id);
      if (marker instanceof HTMLAnchorElement && marker.dataset.referenceId) revealMarker(marker);
    };
    const frame = window.requestAnimationFrame(followMarkerHash);
    window.addEventListener("hashchange", followMarkerHash);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", followMarkerHash);
    };
  }, []);

  // A saved hash must not steal focus when a reader manually reopens the list.
  const requestedCitation = useRef<string | null>(null);
  useEffect(() => {
    if (!isCollapsible) return;

    const revealFromHash = () => {
      const id = window.location.hash.slice(1);
      if (!hiddenAnchorIds.has(id) || document.getElementById(id)) return;
      requestedCitation.current = id;
      setIsExpanded(true);
    };

    const revisitHash = (event: MouseEvent) => {
      // Clicking a link to the existing hash does not fire a hashchange.
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>("a[href^='#']");
      if (link?.hash === window.location.hash) revealFromHash();
    };

    revealFromHash();
    window.addEventListener("hashchange", revealFromHash);
    document.addEventListener("click", revisitHash);
    return () => {
      window.removeEventListener("hashchange", revealFromHash);
      document.removeEventListener("click", revisitHash);
    };
  }, [hiddenAnchorIds, isCollapsible]);

  useEffect(() => {
    const anchorId = requestedCitation.current;
    if (!isExpanded || !anchorId) return;
    requestedCitation.current = null;
    if (window.location.hash !== `#${anchorId}`) return;
    const target = document.getElementById(anchorId);
    if (!target) return;
    target.focus({ preventScroll: true });
    scrollIntoViewRespectingMotion(target, { block: "center" });
  }, [isExpanded]);

  return (
    <div className="max-w-full">
      {/* Safari drops list semantics from list-none lists without an explicit role. */}
      <ol role="list" className="max-w-full list-none space-y-4 p-0">
        {citations.slice(0, visibleLimit).map((citation) => renderCitation(citation, false))}
      </ol>
      {isCollapsible ? (
        <>
          <div className="mt-4 flex justify-center">
            <ExpandButton
              isExpanded={isExpanded}
              onToggle={() => setIsExpanded((value) => !value)}
              variant="count"
              count={hiddenCount}
              ariaControls={listId}
              ariaLabel={
                isExpanded
                  ? t("Show only the first {{count}} citations", { count: visibleLimit })
                  : t("Show {{count}} more citations", { count: hiddenCount })
              }
            />
          </div>
          <ol
            role="list"
            id={listId}
            start={visibleLimit + 1}
            hidden={!isExpanded}
            className="mt-4 max-w-full list-none space-y-4 p-0"
          >
            {isExpanded &&
              citations
                .slice(visibleLimit)
                .map((citation) =>
                  renderCitation(citation, hiddenCount <= LARGE_REFERENCE_REVEAL_LIMIT),
                )}
          </ol>
        </>
      ) : null}
    </div>
  );
}
