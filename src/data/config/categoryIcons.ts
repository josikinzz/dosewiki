import catalog from "../../components/common/iconData.generated.json";
import { iconSlug } from "../../utils/josieIcons";
import { slugify } from "../../utils/slug";
import { resolveChemicalClassKey } from "../indexes/chemicalClassLookup";
import type { IconName } from "@/components/common/Icon";

export const DEFAULT_CATEGORY_ICON: IconName = "lucide:layers";

export const CATEGORY_ICON_KEYS: readonly string[] = Object.keys(catalog.names)
  .filter((key) => key.startsWith("class:"))
  .flatMap((key) => {
    const label = key.slice("class:".length);
    return label.includes("-") ? [label, label.replace(/-/g, " ")] : [label];
  });

export function getChemicalClassIcon(label: string): IconName | undefined {
  const key = resolveChemicalClassKey(label) ?? slugify(label);
  const name = `chemical-class:${key}`;
  return iconSlug(name) ? name : undefined;
}

export function getCategoryIcon(key: string, categoryKey?: string): IconName {
  const trimmed = key.trim();
  if (categoryKey === "opioid" && trimmed === "mynaui:danger-hexagon") return "class:opioid";
  const name = trimmed.includes(":")
    ? trimmed
    : `class:${slugify(trimmed.replace(/\s*\([^)]*\)$/, ""))}`;
  return iconSlug(name) ? name : DEFAULT_CATEGORY_ICON;
}
