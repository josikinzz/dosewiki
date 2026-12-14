import data from "../components/common/iconData.client.generated.json";

// Literal names from the source plus every family code builds from data; the
// full catalog stays server-side in josieIconCatalog.ts.
const families: Readonly<Record<string, Readonly<Record<string, string>>>> = data.names;
const core = new Set<string>(data.core);
const sprite = `/icons/josie.${data.hash}.svg`;
const JOSIE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const owns = (record: object, key: string) => Object.prototype.hasOwnProperty.call(record, key);

export function iconSlug(name: string): string | undefined {
  if (typeof name !== "string") return undefined;
  const colon = name.indexOf(":");
  if (colon < 0) return undefined;
  const prefix = name.slice(0, colon);
  const key = name.slice(colon + 1);
  if (prefix === "josie") return JOSIE_SLUG.test(key) ? key : undefined;
  const family = owns(families, prefix) ? families[prefix] : undefined;
  if (!family || !owns(family, key)) return undefined;
  const encoded = family[key];
  return encoded === "" ? key : encoded.endsWith("-") ? encoded + key : encoded;
}

export function iconFamilyKeys(prefix: string): string[] {
  return owns(families, prefix) ? Object.keys(families[prefix]) : [];
}

/** Core drawings resolve to the sprite inlined in the root layout. */
export function iconHref(name: string): string {
  const slug = iconSlug(name) ?? data.fallback;
  return core.has(slug) ? `#dw-icon-${slug}` : `${sprite}#${slug}`;
}

export function effectIconName(value: string): string | undefined {
  const slug = value.trim().toLowerCase().normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/^\/effects\//, "")
    .replace(/\/$/, "")
    .replace(/[,\s]+/g, "-");
  const name = slug.startsWith("category/")
    ? `category:${slug.slice(9)}`
    : `effect:${slug}`;
  return iconSlug(name) ? name : undefined;
}
