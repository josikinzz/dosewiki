import { MECHANISM_ACTIONS, publishedMechanism } from "@/data/config/publishedMechanisms";
import { iconSlug } from "@/utils/josieIcons";
import { publicHref } from "@/utils/publicHref";
import { slugify } from "@/utils/slug";

export function parseMechanismEntry(entry: string): {
  base: string;
  qualifier?: string;
} {
  const match = entry.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (match) {
    const base = match[1].trim();
    const qualifier = match[2]?.trim();
    if (base.length > 0) {
      return {
        base,
        qualifier: qualifier && qualifier.length > 0 ? qualifier : undefined,
      };
    }
  }
  return { base: entry.trim() };
}

export function mechanismActivityIcon(base: string, qualifier?: string | null): string | undefined {
  const text = base.trim().toLowerCase();
  if (text.includes(" and ")) return undefined;
  const phrase = MECHANISM_ACTIONS.includes(text) ? text : splitMechanismActivity(text).activity;
  if (!phrase) return undefined;
  const modifier = qualifier?.trim().toLowerCase();
  const action = phrase === "agonist" && (modifier === "partial" || modifier === "inverse")
    ? `${modifier} agonist`
    : phrase;
  const name = `pharmacology:${slugify(action)}`;
  return iconSlug(name) ? name : undefined;
}

export function splitMechanismActivity(base: string): {
  site: string;
  activity?: string;
} {
  const lower = base.toLowerCase();
  for (const phrase of MECHANISM_ACTIONS) {
    if (!lower.endsWith(` ${phrase}`)) continue;
    const site = base.slice(0, base.length - phrase.length - 1).trimEnd();
    if (site.length > 0) {
      return { site, activity: base.slice(base.length - phrase.length) };
    }
  }
  return { site: base };
}

/** Undefined when the label is an assay note with no mechanism page. */
export function getMechanismPath(base: string, qualifier?: string) {
  const published = publishedMechanism(base, qualifier);
  if (!published) return undefined;

  return {
    baseSlug: published.slug,
    qualifierSlug: published.qualifier?.slug,
    href: publicHref.mechanism(published.slug, published.qualifier?.slug),
  };
}
