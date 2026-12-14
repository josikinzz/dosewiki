"use client";

import { useLayoutEffect, useRef, type SyntheticEvent } from "react";
import { Icon } from "@/components/common/Icon";
import { MoleculeImage } from "@/components/pages/MoleculeImage";
import { useT } from "@/i18n/client";

const ZOOM_DURATION_MS = 340;
const ZOOM_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

function revealLoadedMolecule(event: SyntheticEvent<HTMLImageElement>) {
  event.currentTarget.classList.add("theme-hero-molecule-arrive");
}

function visibleMoleculeImage(root: HTMLElement | null) {
  if (!root) return null;
  return (
    Array.from(root.querySelectorAll("img")).find(
      (image) => image.getClientRects().length > 0,
    ) ?? null
  );
}

function objectPositionFraction(value: string | undefined) {
  if (!value) return 0.5;
  if (value.endsWith("%")) return Number.parseFloat(value) / 100;
  if (value === "left" || value === "top") return 0;
  if (value === "right" || value === "bottom") return 1;
  return 0.5;
}

function containedBox(image: HTMLImageElement, ratio: number) {
  const rect = image.getBoundingClientRect();
  const [positionX, positionY] = getComputedStyle(image).objectPosition.split(" ");
  const width = Math.min(rect.width, rect.height * ratio);
  const height = width / ratio;
  return {
    width,
    centerX:
      rect.left + (rect.width - width) * objectPositionFraction(positionX) + width / 2,
    centerY:
      rect.top + (rect.height - height) * objectPositionFraction(positionY) + height / 2,
  };
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function HeroMoleculeImage({
  src,
  alt,
  enlarged,
  onEnlargedChange,
}: {
  src: string;
  alt: string;
  enlarged: boolean;
  onEnlargedChange: (enlarged: boolean) => void;
}) {
  const t = useT();
  const rootRef = useRef<HTMLButtonElement>(null);
  const zoomFrom = useRef<{
    image: HTMLImageElement;
    ratio: number;
    box: ReturnType<typeof containedBox>;
  } | null>(null);

  function toggle() {
    const image = visibleMoleculeImage(rootRef.current);
    if (image && !prefersReducedMotion()) {
      const ratio =
        image.naturalWidth > 0 && image.naturalHeight > 0
          ? image.naturalWidth / image.naturalHeight
          : 1;
      zoomFrom.current = { image, ratio, box: containedBox(image, ratio) };
    }
    onEnlargedChange(!enlarged);
  }

  // FLIP: measure the new box once after React commits, before paint, and
  // animate from the old one. No synchronous render inside the click.
  useLayoutEffect(() => {
    const from = zoomFrom.current;
    zoomFrom.current = null;
    if (!from || !from.image.isConnected) return;
    const to = containedBox(from.image, from.ratio);
    if (to.width <= 0) return;
    const scale = from.box.width / to.width;
    const dx = from.box.centerX - to.centerX;
    const dy = from.box.centerY - to.centerY;
    from.image.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
        { transform: "none" },
      ],
      { duration: ZOOM_DURATION_MS, easing: ZOOM_EASING },
    );
  }, [enlarged]);

  const action = enlarged
    ? t("Shrink molecule structure")
    : t("Enlarge molecule structure");
  return (
    <div data-hero-molecule-layout="" data-molecule-enlarged={enlarged || undefined}>
      <button
        ref={rootRef}
        type="button"
        aria-pressed={enlarged}
        title={action}
        onClick={toggle}
        className={`theme-focus-ring theme-hero-molecule-zoom relative block w-full rounded-control ${enlarged ? "cursor-zoom-out" : "cursor-zoom-in"}`}
      >
        {!enlarged && (
          <Icon
            icon="lucide:maximize-2"
            size={15}
            className="theme-structure-zoom-icon"
          />
        )}
        <MoleculeImage
          src={src}
          alt={alt}
          width={256}
          height={256}
          priority
          onLoad={revealLoadedMolecule}
          className="theme-molecule-image mx-auto w-full object-contain"
        />
        <span className="sr-only">{action}</span>
      </button>
    </div>
  );
}
