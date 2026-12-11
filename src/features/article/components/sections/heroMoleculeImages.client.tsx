"use client";

import {
  useCallback,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from "react";
import { flushSync } from "react-dom";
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

function useMoleculeZoom() {
  const [enlarged, setEnlarged] = useState(false);
  const rootRef = useRef<HTMLButtonElement>(null);

  const toggle = useCallback(() => {
    const image = visibleMoleculeImage(rootRef.current);
    if (!image) {
      setEnlarged((value) => !value);
      return;
    }
    const ratio =
      image.naturalWidth > 0 && image.naturalHeight > 0
        ? image.naturalWidth / image.naturalHeight
        : 1;
    const from = containedBox(image, ratio);
    flushSync(() => setEnlarged((value) => !value));
    if (prefersReducedMotion()) return;
    const to = containedBox(image, ratio);
    if (to.width <= 0) return;
    const scale = from.width / to.width;
    const dx = from.centerX - to.centerX;
    const dy = from.centerY - to.centerY;
    image.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
        { transform: "none" },
      ],
      { duration: ZOOM_DURATION_MS, easing: ZOOM_EASING },
    );
  }, []);

  return { enlarged, rootRef, toggle };
}

interface MoleculeZoomButtonProps {
  className: string;
  enlarged: boolean;
  rootRef: RefObject<HTMLButtonElement | null>;
  onToggle: () => void;
  children: ReactNode;
}

function MoleculeZoomButton({
  className,
  enlarged,
  rootRef,
  onToggle,
  children,
}: MoleculeZoomButtonProps) {
  const t = useT();
  return (
    <button
      ref={rootRef}
      type="button"
      aria-pressed={enlarged}
      title={
        enlarged
          ? t("Shrink molecule structure")
          : t("Enlarge molecule structure")
      }
      onClick={onToggle}
      className={`theme-focus-ring theme-hero-molecule-zoom block rounded-xl ${enlarged ? "cursor-zoom-out" : "cursor-zoom-in"} ${className}`}
    >
      {children}
      <span className="sr-only">{t("Enlarge molecule structure")}</span>
    </button>
  );
}

interface DesktopMoleculeImageProps {
  alt: string;
  placement: "top" | "below-title";
  src: string;
}

export function DesktopMoleculeImage({
  alt,
  placement,
  src,
}: DesktopMoleculeImageProps) {
  const { enlarged, rootRef, toggle } = useMoleculeZoom();
  return (
    <div
      data-hero-molecule-layout={placement}
      data-molecule-enlarged={enlarged ? "true" : undefined}
      className={`mb-3 hidden w-48 md:float-right md:block md:w-64${placement === "below-title" ? " mt-4" : ""}`}
    >
      <MoleculeZoomButton
        className="h-full w-full"
        enlarged={enlarged}
        rootRef={rootRef}
        onToggle={toggle}
      >
        <MoleculeImage
          src={src}
          alt={alt}
          width={256}
          height={256}
          priority
          sizes="(min-width: 768px) 16rem, 0px"
          onLoad={revealLoadedMolecule}
          className="theme-molecule-image h-48 w-48 object-contain drop-shadow-[0_8px_16px_color-mix(in_srgb,var(--theme-accent)_30%,transparent)] md:h-64 md:w-64"
        />
      </MoleculeZoomButton>
    </div>
  );
}

export function MobileMoleculeImage({ src, alt }: { src: string; alt: string }) {
  const { enlarged, rootRef, toggle } = useMoleculeZoom();
  return (
    <div
      data-molecule-enlarged={enlarged ? "true" : undefined}
      className={`my-5 flex justify-center md:hidden${enlarged ? " -mx-3 sm:-mx-5" : ""}`}
    >
      <MoleculeZoomButton
        className={enlarged ? "w-full" : "flex w-72 max-w-[85%] justify-center"}
        enlarged={enlarged}
        rootRef={rootRef}
        onToggle={toggle}
      >
        <MoleculeImage
          src={src}
          alt={alt}
          width={288}
          height={288}
          priority
          sizes="(max-width: 767px) min(85vw, 18rem), 0px"
          onLoad={revealLoadedMolecule}
          className={`theme-molecule-image h-auto object-contain drop-shadow-[0_8px_16px_color-mix(in_srgb,var(--theme-accent)_30%,transparent)] ${enlarged ? "max-h-[80svh] w-full" : "w-full"}`}
        />
      </MoleculeZoomButton>
    </div>
  );
}
