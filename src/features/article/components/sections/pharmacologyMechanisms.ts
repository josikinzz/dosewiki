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

const MECHANISM_ACTIVITY_PHRASES = [
  "positive allosteric modulator",
  "negative allosteric modulator",
  "allosteric modulator",
  "reuptake inhibitor",
  "uptake inhibitor",
  "releasing agent",
  "partial agonist",
  "inverse agonist",
  "co-agonist",
  "antagonist",
  "modulator",
  "inhibitor",
  "agonist",
  "blocker",
  "ligand",
  "agent",
];

export function mechanismActivityIcon(base: string, qualifier?: string | null): string | undefined {
  const text = base.trim().toLowerCase();
  if (text.includes(" and ")) return undefined;
  const phrase = MECHANISM_ACTIVITY_PHRASES.includes(text) ? text : splitMechanismActivity(text).activity;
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
  for (const phrase of MECHANISM_ACTIVITY_PHRASES) {
    if (!lower.endsWith(` ${phrase}`)) continue;
    const site = base.slice(0, base.length - phrase.length - 1).trimEnd();
    if (site.length > 0) {
      return { site, activity: base.slice(base.length - phrase.length) };
    }
  }
  return { site: base };
}

export function getMechanismPath(base: string, qualifier?: string) {
  const baseSlug = slugify(base);
  const qualifierSlug = qualifier ? slugify(qualifier) : undefined;

  return {
    baseSlug,
    qualifierSlug,
    href: publicHref.mechanism(baseSlug, qualifierSlug),
  };
}
