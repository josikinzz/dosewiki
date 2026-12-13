import catalog from "../components/common/iconData.generated.json";

const names = new Map<string, string>(Object.entries(catalog.names));
const slugs = new Set(names.values());
const sprite = `/icons/josie.svg?v=${catalog.hash}`;

export function iconSlug(name: string): string | undefined {
  if (typeof name !== "string") return undefined;
  if (name.startsWith("josie:")) {
    const slug = name.slice(6);
    return slugs.has(slug) ? slug : undefined;
  }
  return names.get(name);
}

export function iconHref(name: string): string {
  return `${sprite}#${iconSlug(name) ?? catalog.names["lucide:circle-help"]}`;
}

export function effectIconName(value: string): string | undefined {
  const slug = value.trim().toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^\/effects\//, "")
    .replace(/\/$/, "")
    .replace(/[,\s]+/g, "-");
  const name = slug.startsWith("category/")
    ? `category:${slug.slice(9)}`
    : `effect:${slug}`;
  return names.has(name) ? name : undefined;
}
