"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useEditSlots } from "../../EditSlots";
import { ExpandButton } from "@/components/common/ExpandButton";
import { DisclosureGlyph } from "@/components/common/DisclosureGlyph";
import { useT } from "@/i18n/client";
import type { LegalityRowVariant, LegalityTone } from "./LegalitySectionView";

export type { LegalityRowVariant, LegalityTone } from "./LegalitySectionView";

const ROW = "[data-legality-row]";

function rowParts(row: Element) {
  const toggle = row.querySelector<HTMLButtonElement>(
    ":scope > .legality-row-head > .legality-row-toggle",
  );
  const details = toggle
    ? document.getElementById(toggle.getAttribute("aria-controls") ?? "")
    : null;
  return { toggle, details };
}

function setRowExpanded(row: Element, expanded: boolean) {
  const { toggle, details } = rowParts(row);
  if (!toggle || !details) return;
  if (row.hasAttribute("data-expanded") === expanded) return;
  row.toggleAttribute("data-expanded", expanded);
  toggle.setAttribute("aria-expanded", String(expanded));
  const nextLabel = toggle.dataset.hideLabel;
  if (nextLabel) {
    toggle.dataset.hideLabel = toggle.getAttribute("aria-label") ?? "";
    toggle.setAttribute("aria-label", nextLabel);
  }
  toggle
    .querySelector(".disclosure-glyph[data-state]")
    ?.setAttribute("data-state", expanded ? "open" : "closed");
  if (expanded) details.removeAttribute("hidden");
  else details.setAttribute("hidden", "until-found");
}

/** Opens every row that owns the element, including the element's own row. */
function expandOwners(root: HTMLElement, target: Element) {
  for (
    let row = target.closest(ROW);
    row && root.contains(row);
    row = row.parentElement?.closest(ROW) ?? null
  ) {
    setRowExpanded(row, true);
  }
}

const FLAG_SIZE = {
  country: { width: 24, height: 24, className: "theme-country-flag h-5 w-5 shrink-0" },
  state: {
    width: 24,
    height: 16,
    className: "h-4 w-6 shrink-0 overflow-hidden rounded-chip object-cover object-center",
  },
} as const;

/**
 * A stateless row. LegalityDisclosures owns opening, find-in-page and hash
 * reveals for every row, so a row holds no state, effects or listeners.
 * The markup renders here, not on the server, to keep it out of the payload.
 */
export function LegalityRowView({
  anchorId,
  name,
  variant,
  flagSrc,
  statusLabel,
  statusTitle,
  cityState,
  statusTone,
  statusRepeatsGroup = false,
  details,
  hasDetails = true,
}: {
  anchorId?: string;
  name: string;
  variant: LegalityRowVariant;
  flagSrc?: string;
  statusLabel?: ReactNode;
  statusTitle?: string;
  cityState?: string;
  statusTone: LegalityTone;
  /** Leaves the status to the group heading, except for screen readers. */
  statusRepeatsGroup?: boolean;
  details: ReactNode;
  hasDetails?: boolean;
}) {
  const t = useT();
  const editStatus = useEditSlots()?.status;
  const status = typeof statusLabel === "string" ? t(statusLabel) : statusLabel;
  const fallbackId = useId();
  const baseId = anchorId ?? fallbackId;
  const detailsId = `${baseId}-details`;
  const statusId = `${baseId}-status`;
  const label = t(name);
  const flag = flagSrc && variant !== "city" ? FLAG_SIZE[variant] : null;
  return (
    <div
      id={anchorId}
      tabIndex={anchorId && !hasDetails ? -1 : undefined}
      className="legality-row"
      data-variant={variant}
      data-legality-row={hasDetails ? "" : undefined}
    >
      <div className="legality-row-head">
        {flag ? (
          // Small static flags. A plain img keeps next/image out of every row.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={flagSrc}
            alt=""
            width={flag.width}
            height={flag.height}
            loading="lazy"
            decoding="async"
            className={flag.className}
          />
        ) : null}
        <div className="legality-row-text">
          <span className="legality-row-name theme-text-primary">{label}</span>
          {statusLabel && statusRepeatsGroup && !editStatus ? (
            <span id={statusId} className="sr-only">
              {status}
            </span>
          ) : statusLabel ? (
            <span
              id={statusId}
              className="legality-row-status theme-status-text text-xs font-medium"
              data-badge-tone={statusTone}
              title={statusTitle ? t(statusTitle) : typeof status === "string" ? status : undefined}
            >
              <span aria-hidden className="legality-row-dot" />
              <span className="min-w-0">
                {editStatus?.(variant, name, cityState) ?? status}
              </span>
            </span>
          ) : null}
        </div>
        {/* Status text can include a citation. Keep those links outside and above the row button. */}
        {hasDetails && (
          <button
            type="button"
            aria-controls={detailsId}
            aria-expanded="false"
            aria-describedby={statusLabel ? statusId : undefined}
            aria-label={t("Show details for {{name}}", { name: label })}
            data-hide-label={t("Hide details for {{name}}", { name: label })}
            className="legality-row-toggle theme-focus-ring theme-text-muted"
          >
            <span aria-hidden="true" data-expand-indicator="" className="inline-flex shrink-0 items-center">
              <DisclosureGlyph isExpanded={false} />
            </span>
          </button>
        )}
      </div>
      {hasDetails ? (
        <div id={detailsId} hidden className="legality-row-details">
          {details}
        </div>
      ) : (
        details
      )}
    </div>
  );
}

/**
 * One controller for every legality row, so a long country list adds no
 * state or listeners per row.
 */
export function LegalityDisclosures({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    // React renders `hidden` as a boolean. Upgrade collapsed details so
    // find-in-page can search and reveal them.
    for (const row of root.querySelectorAll(`${ROW}:not([data-expanded])`)) {
      rowParts(row).details?.setAttribute("hidden", "until-found");
    }

    const onClick = (event: MouseEvent) => {
      const toggle = (event.target as Element | null)?.closest(
        ".legality-row-toggle",
      );
      const row = toggle?.closest(ROW);
      if (!row || !root.contains(row)) return;
      setRowExpanded(row, !row.hasAttribute("data-expanded"));
    };
    // The browser removes `hidden` itself; record the open state to match.
    const onBeforeMatch = (event: Event) => {
      if (event.target instanceof Element) expandOwners(root, event.target);
    };
    const revealHash = () => {
      const hash = decodeURIComponent(window.location.hash.slice(1));
      const target = hash ? document.getElementById(hash) : null;
      if (target && root.contains(target)) expandOwners(root, target);
    };

    revealHash();
    root.addEventListener("click", onClick);
    root.addEventListener("beforematch", onBeforeMatch);
    window.addEventListener("hashchange", revealHash);
    return () => {
      root.removeEventListener("click", onClick);
      root.removeEventListener("beforematch", onBeforeMatch);
      window.removeEventListener("hashchange", revealHash);
    };
  }, []);

  return (
    <div ref={rootRef} className={className}>
      {children}
    </div>
  );
}

const VISIBLE_COUNTRIES = 10;
// Hiding one or two rows would cost more than it saves.
const FOLD_ABOVE = 12;

/**
 * Lists one status's countries in two columns, A to Z across, and folds a long
 * list. Folded rows stay in the page for find-in-page, map links
 * and saved addresses, and none is remounted when the list opens.
 */
export function LegalityCountryList({ rows }: { rows: { key: string; row: ReactNode }[] }) {
  const t = useT();
  const listId = useId();
  const listRef = useRef<HTMLDivElement | null>(null);
  const followedHash = useRef(false);
  const [open, setOpen] = useState(false);
  const limit = rows.length > FOLD_ABOVE ? VISIBLE_COUNTRIES : rows.length;
  const hiddenCount = rows.length - limit;

  useEffect(() => {
    const list = listRef.current;
    if (!list || open || !hiddenCount) return;
    const folded = [...list.querySelectorAll<HTMLElement>("[data-legality-folded]")];
    for (const row of folded) row.setAttribute("hidden", "until-found");
    // Show the rows now: a map link moves focus before React renders again.
    const reveal = () => {
      for (const row of folded) row.removeAttribute("hidden");
      setOpen(true);
    };
    const revealHash = () => {
      const target = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
      if (target && folded.some((row) => row.contains(target))) reveal();
    };
    // Follow the saved address once, so closing the list keeps it closed.
    if (!followedHash.current) revealHash();
    followedHash.current = true;
    list.addEventListener("beforematch", reveal);
    window.addEventListener("hashchange", revealHash);
    return () => {
      list.removeEventListener("beforematch", reveal);
      window.removeEventListener("hashchange", revealHash);
    };
  }, [open, hiddenCount]);

  return (
    <>
      <div ref={listRef} id={listId} className="grid min-w-0 items-start sm:grid-cols-2 sm:gap-x-10">
        {rows.map(({ key, row }, index) => {
          const folded = !open && index >= limit;
          return (
            <div
              key={key}
              hidden={folded}
              data-legality-folded={folded ? "" : undefined}
              // A country with states opens across both columns.
              className="min-w-0 sm:has-[>[data-expanded]_[data-variant=state]]:col-span-full"
            >
              {row}
            </div>
          );
        })}
      </div>
      {hiddenCount ? (
        <div className="mt-2 flex justify-center">
          <ExpandButton
            isExpanded={open}
            onToggle={() => setOpen((value) => !value)}
            variant="count"
            count={hiddenCount}
            ariaControls={listId}
            ariaLabel={open ? t("Show fewer countries") : t("Show {{count}} more countries", { count: hiddenCount })}
          />
        </div>
      ) : null}
    </>
  );
}
