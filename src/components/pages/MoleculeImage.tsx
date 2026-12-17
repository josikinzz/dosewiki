import type { ComponentProps, ReactEventHandler, SyntheticEvent } from "react";

import type { AppImage } from "@/components/common/AppImage";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { moleculeImageUrlForAppearance } from "@/data/mappings/moleculeOverrideUrl";
import type { ColorScheme } from "@/theme";

type MoleculeImageProps = Omit<ComponentProps<typeof AppImage>, "alt" | "src" | "unoptimized"> & {
  /** Name the structure, or pass "" when nearby text already does. */
  alt: string;
  src: string;
  onLoad?: ReactEventHandler<HTMLImageElement>;
};

const COLOR_SCHEMES: readonly ColorScheme[] = ["dark", "light"];

function replayCompletedLoad(onLoad: ReactEventHandler<HTMLImageElement>) {
  return (image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalWidth > 0) {
      onLoad({ currentTarget: image, target: image } as unknown as SyntheticEvent<HTMLImageElement>);
    }
  };
}

export function MoleculeImage({
  src,
  alt,
  width,
  height,
  className,
  draggable,
  style,
  title,
  priority = false,
  loading,
  onLoad,
}: MoleculeImageProps) {
  const replayRef = onLoad ? replayCompletedLoad(onLoad) : undefined;
  return COLOR_SCHEMES.map((scheme) => {
    const isDefaultScheme = scheme === SITE_FLAVOR_CONFIG.defaultColorScheme;
    return (
      <img
        key={scheme}
        ref={replayRef}
        src={moleculeImageUrlForAppearance(src, scheme)}
        alt={alt}
        width={width}
        height={height}
        className={className}
        draggable={draggable}
        title={title}
        data-molecule-colorway={`pro-${scheme}`}
        loading={isDefaultScheme ? (priority ? "eager" : loading ?? "lazy") : "lazy"}
        fetchPriority={priority && isDefaultScheme ? "high" : undefined}
        decoding="async"
        onLoad={onLoad}
        style={{ color: "transparent", ...style }}
      />
    );
  });
}
