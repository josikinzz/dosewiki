import { draftMoleculeImageUrl } from "@/features/dev/components/articlePreviewModel";
import { EFFECT_INDEX_MOLECULE_PALETTES } from "@/data/mappings/moleculePalette";
import { cn } from "@/lib/utils";

// The article's dark palette keeps even the small R labels legible in either editor theme.
// An image also isolates each drawing's SVG masks from the other review figures.
export function MoleculeImage({ svg, className }: { svg: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- In-memory article preview.
    <img
      alt=""
      className={cn("size-full min-h-0 min-w-0 rounded-card object-contain p-3", className)}
      style={{ backgroundColor: EFFECT_INDEX_MOLECULE_PALETTES.dark.surface }}
      src={draftMoleculeImageUrl(svg, "dark")}
    />
  );
}
