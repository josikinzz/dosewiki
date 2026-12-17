import data from "../components/common/iconData.client.generated.json";
import { substanceRouteAliases } from "../../lib/next/substanceRouteAliases";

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

const substanceAliases = new Map<string, string>([
  ...Object.entries(substanceRouteAliases),
  ["alpha-pvp", "a-pvp"],
  ["gamma-hydroxybutyrate", "ghb"],
  ["nitrous-oxide", "nitrous"],
  ["salvia-divinorum", "salvia"],
  ["dph", "diphenhydramine"],
  ["mxe", "methoxetamine"],
  ["dck", "deschloroketamine"],
  ["2f-dck", "2-fluorodeschloroketamine"],
  ["o-dsmt", "o-desmethyltramadol"],
  ["acetaminophen", "paracetamol"],
  ["datura-stramonium", "datura"],
  ["psilocybin-mushroom", "psilocybin-mushrooms"],
  ["thc", "cannabis"],
  ["syrian-rue", "harmine"],
  ["3-4-dcmp", "3-4-dichloromethylphenidate"],
  ["a-pcyp", "alpha-pcyp"],
]);

export function substanceIconName(value: string): string | undefined {
  if (typeof value !== "string") return undefined;
  let text = value.trim().toLowerCase().replace(/α/g, "a").replace(/β/g, "b").replace(/[?#].*$/, "");
  if (text.startsWith("/")) text = text.split("/").filter(Boolean).pop() ?? "";
  const plain = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  for (const candidate of [plain, plain.replace(/\s*\([^)]*\)\s*$/, "")]) {
    const slug = candidate.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    for (const key of [slug, substanceAliases.get(slug)]) {
      const name = `substance:${key}`;
      if (key && iconSlug(name)) return name;
    }
  }
  return undefined;
}
