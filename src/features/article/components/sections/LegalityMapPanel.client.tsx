"use client";

import {
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useT, useUiLocale } from "@/i18n/client";
import { cn } from "@/lib/utils";
import styles from "./LegalityMapPanel.module.css";

const SIDEWAYS_QUERY = "(orientation: portrait) and (pointer: coarse) and (max-width: 767px)";
const MAX_ZOOM = 6;
const ZOOM_STEP = 1.8;
const DRAG_THRESHOLD = 6;
// How far a fingertip may miss a small country.
const TOUCH_REACH = 12;

type MapPanelProps = {
  children: ReactNode;
  legend: ReactNode;
  aspectRatio: number;
  viewBox: string;
  shapesHref: string;
  /** Countries with an outline but no entry, by ISO code. */
  blankCodes: string[];
};

type Region = {
  element: Element;
  name: string;
  status: string;
  tone?: string;
  flag?: string;
  anchorId?: string;
};

type Point = { x: number; y: number };
type View = Point & { zoom: number };
const HOME: View = { x: 0, y: 0, zoom: 1 };
const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(1, zoom));
// The browser opens these in a new tab or window.
const isModified = (event: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }) =>
  event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

function regionAt(target: EventTarget | null): Region | null {
  const element = target instanceof Element ? target.closest("[data-map-name]") : null;
  if (!element) return null;
  const href = element.getAttribute("href");
  return {
    element,
    name: element.getAttribute("data-map-name") ?? "",
    status: element.getAttribute("data-map-status") ?? "",
    tone: element.getAttribute("data-badge-tone") ?? undefined,
    flag: element.getAttribute("data-map-flag") ?? undefined,
    anchorId: href?.startsWith("#") ? href.slice(1) : undefined,
  };
}

/** The region under a fingertip, or the nearest one it just missed. */
function regionNear(target: EventTarget | null, x: number, y: number, touch: boolean): Region | null {
  const direct = regionAt(target);
  if (direct || !touch) return direct;
  for (let step = 0; step < 8; step += 1) {
    const angle = (step * Math.PI) / 4;
    const near = regionAt(document.elementFromPoint(
      x + Math.cos(angle) * TOUCH_REACH,
      y + Math.sin(angle) * TOUCH_REACH,
    ));
    if (near?.anchorId) return near;
  }
  return null;
}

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

function RegionStatus({ region }: { region: Region }) {
  if (!region.status) return null;
  return (
    <span className="theme-status-text flex items-center gap-1.5 text-xs" data-badge-tone={region.tone ?? "gray"}>
      {region.tone ? <span aria-hidden className="legality-row-dot" /> : null}
      {region.status}
    </span>
  );
}

/** Names the region under a mouse. Touch has no hover, so it is skipped there. */
function useMapTip() {
  const [region, setRegion] = useState<Region | null>(null);
  const tip = useRef<HTMLDivElement>(null);
  const pointer = useRef<Point>({ x: 0, y: 0 });

  const place = useCallback(() => {
    const element = tip.current;
    const box = element?.parentElement?.getBoundingClientRect();
    if (!element || !box) return;
    const { offsetWidth: width, offsetHeight: height } = element;
    const x = pointer.current.x - box.left;
    const y = pointer.current.y - box.top;
    const left = Math.min(Math.max(4, x - width / 2), box.width - width - 4);
    const top = y - height - 14 < 0 ? y + 22 : y - height - 14;
    element.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }, []);

  useLayoutEffect(place, [place, region]);

  const hide = useCallback(() => setRegion(null), []);
  const follow = useCallback((event: ReactPointerEvent) => {
    if (event.pointerType !== "mouse") return;
    pointer.current = { x: event.clientX, y: event.clientY };
    const next = regionAt(event.target);
    setRegion((current) => (current?.element === next?.element ? current : next));
    place();
  }, [place]);

  const node = region ? (
    <div ref={tip} aria-hidden className={cn(styles.tip, "theme-overlay-surface rounded-control border")}>
      <div className="theme-text-primary text-sm font-medium">{region.name}</div>
      <RegionStatus region={region} />
    </div>
  ) : null;
  return { node, follow, hide };
}

/** Countries without an entry. They only need a name, so they load with the viewer. */
function BlankCountries({ codes, shapesHref, viewBox }: { codes: string[]; shapesHref: string; viewBox: string }) {
  const t = useT();
  const locale = useUiLocale();
  const names = new Intl.DisplayNames([locale, "en"], { type: "region" });
  return (
    <svg aria-hidden viewBox={viewBox} className="absolute inset-0 h-full w-full">
      {codes.map((code) => (
        <g
          key={code}
          className={styles.blank}
          data-map-name={names.of(code.toUpperCase())}
          data-map-status={t("Nothing on file")}
          data-map-flag={`/flags/${code}.svg`}
        >
          <use href={`${shapesHref}#c-${code}`} />
        </g>
      ))}
    </svg>
  );
}

function MapViewer({
  children,
  legend,
  aspectRatio,
  viewBox,
  shapesHref,
  blankCodes,
  onDetails,
}: MapPanelProps & { onDetails: (anchorId: string) => void }) {
  const t = useT();
  const stage = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const view = useRef<View>(HOME);
  const pointers = useRef(new Map<number, Point>());
  const moved = useRef(false);
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState<Region | null>(null);
  const tip = useMapTip();

  // Screen positions, measured from the middle of the stage along its own axes.
  const toStage = useCallback((x: number, y: number): Point => {
    const box = stage.current?.getBoundingClientRect();
    if (!box) return { x: 0, y: 0 };
    const dx = x - (box.left + box.width / 2);
    const dy = y - (box.top + box.height / 2);
    return window.matchMedia(SIDEWAYS_QUERY).matches ? { x: dy, y: -dx } : { x: dx, y: dy };
  }, []);

  const apply = useCallback((next: View, glide = false) => {
    const element = map.current;
    if (!element) return;
    const scale = clampZoom(next.zoom);
    // Enough room to zoom into any point of the map without it drifting.
    const roomX = (element.offsetWidth * (scale - 1)) / 2;
    const roomY = (element.offsetHeight * (scale - 1)) / 2;
    view.current = {
      zoom: scale,
      x: Math.min(roomX, Math.max(-roomX, next.x)),
      y: Math.min(roomY, Math.max(-roomY, next.y)),
    };
    element.toggleAttribute("data-glide", glide);
    element.style.transform = `translate(${view.current.x}px, ${view.current.y}px) scale(${scale})`;
    setZoom(scale);
  }, []);

  const zoomAround = useCallback((center: Point, nextZoom: number, glide = false) => {
    const { x, y, zoom: from } = view.current;
    const ratio = clampZoom(nextZoom) / from;
    apply({
      zoom: from * ratio,
      x: center.x - (center.x - x) * ratio,
      y: center.y - (center.y - y) * ratio,
    }, glide);
  }, [apply]);

  useEffect(() => {
    const frame = stage.current;
    if (!frame) return;
    // React's wheel listener is passive, and the page must not zoom instead.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const amount = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      zoomAround(toStage(event.clientX, event.clientY), view.current.zoom * Math.exp(-amount * (event.ctrlKey ? 0.01 : 0.002)));
    };
    frame.addEventListener("wheel", onWheel, { passive: false });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => apply(view.current));
    observer?.observe(frame);
    return () => {
      frame.removeEventListener("wheel", onWheel);
      observer?.disconnect();
    };
  }, [apply, toStage, zoomAround]);

  useEffect(() => {
    const element = selected?.element;
    element?.setAttribute("data-map-selected", "");
    return () => element?.removeAttribute("data-map-selected");
  }, [selected]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if (!pointers.current.size) moved.current = false;
    else moved.current = true;
    pointers.current.set(event.pointerId, toStage(event.clientX, event.clientY));
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const before = pointers.current.get(event.pointerId);
    if (!before) {
      tip.follow(event);
      return;
    }
    const now = toStage(event.clientX, event.clientY);
    if (!moved.current) {
      if (Math.hypot(now.x - before.x, now.y - before.y) < DRAG_THRESHOLD) return;
      moved.current = true;
      tip.hide();
      stage.current?.setAttribute("data-panning", "");
      stage.current?.setPointerCapture(event.pointerId);
    }
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, now);
    const { x, y, zoom: scale } = view.current;
    if (!other) {
      apply({ zoom: scale, x: x + now.x - before.x, y: y + now.y - before.y });
      return;
    }
    const spread = Math.hypot(before.x - other.x, before.y - other.y) || 1;
    const middle = { x: (before.x + other.x) / 2, y: (before.y + other.y) / 2 };
    // Move and zoom together, so the limits apply to the result of both.
    const nextZoom = clampZoom(scale * (Math.hypot(now.x - other.x, now.y - other.y) / spread));
    const ratio = nextZoom / scale;
    apply({
      zoom: nextZoom,
      x: middle.x + (now.x - before.x) / 2 - (middle.x - x) * ratio,
      y: middle.y + (now.y - before.y) / 2 - (middle.y - y) * ratio,
    });
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(event.pointerId) || pointers.current.size) return;
    stage.current?.removeAttribute("data-panning");
    if (moved.current || event.type !== "pointerup" || isModified(event)) return;
    const touch = event.pointerType !== "mouse";
    setSelected(regionNear(event.target, event.clientX, event.clientY, touch));
  };

  return (
    <div className={styles.frame}>
      <DialogTitle className="sr-only">{t("Legality")}</DialogTitle>
      <div
        ref={stage}
        className={styles.stage}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerLeave={tip.hide}
        // A press must not focus a country's link, which would draw a box around it.
        onMouseDown={(event) => event.preventDefault()}
        onClickCapture={(event) => {
          if (moved.current || !isModified(event)) event.preventDefault();
        }}
        onDragStart={(event) => event.preventDefault()}
      >
        <div
          ref={map}
          className={styles.map}
          style={{ "--map-ratio": aspectRatio, "--map-zoom": zoom } as React.CSSProperties}
        >
          <BlankCountries codes={blankCodes} shapesHref={shapesHref} viewBox={viewBox} />
          {children}
        </div>
        {tip.node}
      </div>
      <div className={styles.bar}>
        <div aria-live="polite" className="min-w-0">
          {selected ? (
            <div className={styles.region}>
              {selected.flag ? (
                // Small static flag, as in the country list.
                // eslint-disable-next-line @next/next/no-img-element
                <img key={selected.flag} src={selected.flag} alt="" width={28} height={28} className="theme-country-flag size-7 shrink-0" />
              ) : null}
              <div className="min-w-0">
                <div className="theme-text-primary font-semibold leading-snug">{selected.name}</div>
                <RegionStatus region={selected} />
              </div>
              {selected.anchorId ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="ms-1 shrink-0"
                  onClick={() => onDetails(selected.anchorId ?? "")}
                >
                  {t("Details")}
                </Button>
              ) : null}
            </div>
          ) : legend}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={t("Zoom out")}
            disabled={zoom <= 1}
            onClick={() => zoomAround({ x: 0, y: 0 }, view.current.zoom / ZOOM_STEP, true)}
          >
            <span className="text-xl" aria-hidden>−</span>
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={t("Zoom in")}
            disabled={zoom >= MAX_ZOOM}
            onClick={() => zoomAround({ x: 0, y: 0 }, view.current.zoom * ZOOM_STEP, true)}
          >
            <span className="text-xl" aria-hidden>+</span>
          </Button>
        </div>
      </div>
      <DialogClose asChild>
        <Button type="button" size="icon" variant="secondary" shape="pill" aria-label={t("Close")} className={styles.close}>
          <Icon icon="lucide:x" size={20} />
        </Button>
      </DialogClose>
    </div>
  );
}

export function LegalityMapPanel(props: MapPanelProps) {
  const { children, legend, blankCodes, shapesHref, viewBox } = props;
  const t = useT();
  const [open, setOpen] = useState(false);
  const pendingRegion = useRef<string | null>(null);
  const tip = useMapTip();
  // Only a mouse can ask these for a name here, so they wait for one.
  const [hovered, setHovered] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <figure className="mb-6" data-testid="legality-map">
        <div
          className={styles.inline}
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse") setHovered(true);
          }}
          onPointerMove={tip.follow}
          onPointerLeave={tip.hide}
        >
          {hovered ? <BlankCountries codes={blankCodes} shapesHref={shapesHref} viewBox={viewBox} /> : null}
          {children}
          {tip.node}
        </div>
        <figcaption className="mt-3 flex items-center justify-between gap-3">
          <span className="sr-only">{t("Every region on this map is also listed under {{section}}.", { section: t("By Country") })}</span>
          {legend}
          <DialogTrigger asChild>
            <Button type="button" size="icon" variant="ghost" className="shrink-0" aria-label={t("Expand map")} title={t("Expand map")}>
              <Icon icon="lucide:maximize-2" size={18} />
            </Button>
          </DialogTrigger>
        </figcaption>
      </figure>

      <DialogContent
        showClose={false}
        aria-describedby={undefined}
        className="inset-0 block h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 overflow-hidden rounded-none border-0 p-0"
        onCloseAutoFocus={(event) => {
          const id = pendingRegion.current;
          if (id) {
            pendingRegion.current = null;
            event.preventDefault();
            focusRegion(id);
          }
        }}
      >
        <MapViewer
          {...props}
          onDetails={(anchorId) => {
            pendingRegion.current = anchorId;
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
