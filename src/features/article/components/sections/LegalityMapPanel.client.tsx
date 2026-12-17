"use client";

import { type MouseEvent, type ReactNode, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useT } from "@/i18n/client";

const ZOOM_STEPS = [1, 1.5, 2, 3, 4] as const;

type MapPanelProps = {
  children: ReactNode;
  legend: ReactNode;
  aspectRatio: number;
  regions: { anchorId: string; label: string }[];
};

function focusRegion(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  const hash = `#${id}`;
  // Nested state and city entries are inside collapsed rows. Let their
  // hashchange handlers reveal the ancestors before moving focus.
  const focusAfterReveal = () => {
    requestAnimationFrame(() => {
      const toggle = target.querySelector<HTMLButtonElement>(
        "button[aria-expanded]",
      );
      (toggle ?? target).focus({ preventScroll: true });
      target.scrollIntoView({ block: "start" });
    });
  };
  window.addEventListener("hashchange", focusAfterReveal, { once: true });
  if (window.location.hash === hash) {
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else {
    window.location.hash = hash;
  }
}

export function LegalityMapPanel({
  children,
  legend,
  aspectRatio,
  regions,
}: MapPanelProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [zoomStep, setZoomStep] = useState(0);
  const [selection, setSelection] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const pendingRegion = useRef<string | null>(null);
  const zoom = ZOOM_STEPS[zoomStep];

  function changeZoom(nextStep: number) {
    const el = viewport.current;
    if (!el) return;
    const centerX = (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth;
    const centerY = (el.scrollTop + el.clientHeight / 2) / el.scrollHeight;
    flushSync(() => setZoomStep(nextStep));
    el.scrollLeft = centerX * el.scrollWidth - el.clientWidth / 2;
    el.scrollTop = centerY * el.scrollHeight - el.clientHeight / 2;
  }

  function showRegion(anchorId: string) {
    pendingRegion.current = anchorId;
    setOpen(false);
  }

  function handleMapClick(event: MouseEvent<HTMLDivElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const href = (event.target as Element).closest("a")?.getAttribute("href");
    if (!href?.startsWith("#legality-")) return;
    event.preventDefault();
    showRegion(href.slice(1));
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          setZoomStep(window.matchMedia("(max-width: 640px)").matches ? 2 : 0);
          setSelection("");
        }
        setOpen(nextOpen);
      }}
    >
      <figure className="mb-6" data-testid="legality-map">
        <div className="mx-auto w-full max-w-[54rem]">{children}</div>
        <figcaption className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <span className="sr-only">{t("Every region on this map is also listed under {{section}}.", { section: t("By Country") })}</span>
          {legend}
          <DialogTrigger asChild>
            <Button type="button" size="sm" variant="secondary">
              <Icon icon="lucide:maximize-2" size={16} />
              {t("Expand map")}
            </Button>
          </DialogTrigger>
        </figcaption>
      </figure>

      <DialogContent
        showClose={false}
        aria-describedby={undefined}
        className="h-[calc(100dvh-2rem)] max-w-none grid-rows-[auto_minmax(10rem,1fr)_auto_auto] gap-3 p-3 sm:p-5"
        onOpenAutoFocus={() => {
          const el = viewport.current;
          if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
        }}
        onCloseAutoFocus={(event) => {
          const id = pendingRegion.current;
          if (id) {
            pendingRegion.current = null;
            event.preventDefault();
            focusRegion(id);
          }
        }}
      >
        <div className="flex flex-wrap items-center gap-1">
          <DialogTitle className="mr-auto">{t("Legality")}</DialogTitle>
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label={t("Zoom out")}
            disabled={zoomStep === 0}
            onClick={() => changeZoom(zoomStep - 1)}
          >
            <span className="text-xl" aria-hidden>
              −
            </span>
          </Button>
          <output className="w-12 text-center text-sm tabular-nums">
            {zoom * 100}%
          </output>
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label={t("Zoom in")}
            disabled={zoomStep === ZOOM_STEPS.length - 1}
            onClick={() => changeZoom(zoomStep + 1)}
          >
            <span className="text-xl" aria-hidden>
              +
            </span>
          </Button>
          <DialogClose asChild>
            <Button
              type="button"
              size="icon"
              variant="iconClose"
              aria-label={t("Close")}
            >
              <Icon icon="lucide:x" size={18} />
            </Button>
          </DialogClose>
        </div>
        <div
          ref={viewport}
          role="region"
          aria-label={t("Legality")}
          tabIndex={0}
          className="theme-focus-ring min-w-0 overflow-auto overscroll-contain [container-type:size]"
          onClickCapture={handleMapClick}
        >
          <div className="flex min-h-full">
            <div
              className="m-auto shrink-0"
              style={{
                width: `min(${100 * zoom}cqw, ${100 * zoom * aspectRatio}cqh)`,
              }}
            >
              {children}
            </div>
          </div>
        </div>
        {legend}
        <div className="flex min-w-0 items-center gap-2">
          <select
            aria-label={t("By Country")}
            value={selection}
            onChange={(event) => setSelection(event.target.value)}
            className="theme-focus-ring theme-text-primary h-11 min-w-0 max-w-md flex-1 rounded-control border border-dose-border bg-dose-surface-muted px-2 text-[16px] md:text-sm"
          >
            <option value="">{t("By Country")}</option>
            {regions.map((region, index) => (
              <option key={index} value={index}>
                {region.label}
              </option>
            ))}
          </select>
          <Button
            type="button"
            disabled={!selection}
            onClick={() => showRegion(regions[Number(selection)].anchorId)}
          >
            {t("Details")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
