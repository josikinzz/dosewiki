import labels from "@/components/common/iconData.editor.generated.json";
import catalog from "@/components/common/iconData.generated.json";

import { iconFamilyOf, type IconDrawing, type IconLibraryData } from "./iconFamilies";

export function buildIconLibraryData(): IconLibraryData {
  const names: Record<string, string> = catalog.names;
  const bySlug = new Map<string, IconDrawing>();
  for (const [key, slug] of Object.entries(names)) {
    if (!iconFamilyOf(slug)) continue;
    const drawing = bySlug.get(slug) ?? { slug, label: slug, keys: [] };
    drawing.keys.push(key);
    bySlug.set(slug, drawing);
  }
  for (const [option, label] of Object.entries(labels as Record<string, string>)) {
    const drawing = bySlug.get(option.startsWith("josie:") ? option.slice(6) : names[option]);
    if (drawing) drawing.label = label;
  }
  return {
    version: catalog.version,
    sprite: `/icons/josie.${catalog.hash}.svg`,
    drawings: [...bySlug.values()].sort((a, b) => a.label.localeCompare(b.label, "en")),
  };
}
