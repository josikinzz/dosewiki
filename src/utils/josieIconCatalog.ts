import catalog from "../components/common/iconData.generated.json";

const names = new Map<string, string>(Object.entries(catalog.names));
const slugs = new Set(names.values());

export const ICON_SPRITE_PATH = `public/icons/josie.${catalog.hash}.svg`;

/** Validates against every drawing; server and editor code only. */
export function catalogIconSlug(name: string): string | undefined {
  if (typeof name !== "string") return undefined;
  if (name.startsWith("josie:")) {
    const slug = name.slice(6);
    return slugs.has(slug) ? slug : undefined;
  }
  return names.get(name);
}
