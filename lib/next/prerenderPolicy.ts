import type { LocaleCode } from "../../src/i18n/localeRegistry.mjs";
import type { SiteFlavor } from "../../src/config/siteFlavor";
import type { BuildSurface } from "../../scripts/build/build-surface.mjs";

export type SubstancePrerenderPriority = "high" | "normal" | "low";

export type PrerenderBuild = {
  surface: BuildSurface;
  flavor: SiteFlavor;
};

export type PrerenderPolicy = readonly SubstancePrerenderPriority[];

// Release builds read the public corpus from a single-transaction snapshot,
// so prebuilding every public knowledge page no longer costs database load.
const EVERY_TIER: PrerenderPolicy = Object.freeze(["high", "normal", "low"]);

const ON_DEMAND: PrerenderPolicy = Object.freeze([]);

const PUBLIC_DOSEWIKI_POLICY: Readonly<Record<LocaleCode, PrerenderPolicy>> = Object.freeze({
  en: EVERY_TIER,
  "zh-Hans": EVERY_TIER,
  ru: EVERY_TIER,
  fa: EVERY_TIER,
  nl: ON_DEMAND,
  ar: ON_DEMAND,
  cs: ON_DEMAND,
  de: ON_DEMAND,
  es: ON_DEMAND,
  fr: ON_DEMAND,
  hi: ON_DEMAND,
  ja: ON_DEMAND,
  ko: ON_DEMAND,
  pl: ON_DEMAND,
  pt: ON_DEMAND,
});

const EFFECT_INDEX_POLICY: Readonly<Record<LocaleCode, PrerenderPolicy>> = Object.freeze({
  en: EVERY_TIER,
  "zh-Hans": ON_DEMAND,
  ru: ON_DEMAND,
  fa: ON_DEMAND,
  nl: ON_DEMAND,
  ar: ON_DEMAND,
  cs: ON_DEMAND,
  de: ON_DEMAND,
  es: ON_DEMAND,
  fr: ON_DEMAND,
  hi: ON_DEMAND,
  ja: ON_DEMAND,
  ko: ON_DEMAND,
  pl: ON_DEMAND,
  pt: ON_DEMAND,
});

export function resolvePrerenderPolicy(locale: LocaleCode, build: PrerenderBuild): PrerenderPolicy {
  if (build.surface === "editor") return ON_DEMAND;
  const policy = build.flavor === "effectindex" ? EFFECT_INDEX_POLICY : PUBLIC_DOSEWIKI_POLICY;
  return policy[locale] ?? ON_DEMAND;
}

export function prerendersLocale(locale: LocaleCode, build: PrerenderBuild): boolean {
  return resolvePrerenderPolicy(locale, build).length > 0;
}

export const EDITOR_DYNAMIC_PROBE = "__editor_dynamic_probe__";

export async function selectStaticParams<Params>(
  surface: BuildSurface,
  probe: Params,
  load: () => readonly Params[] | Promise<readonly Params[]>,
): Promise<Params[]> {
  if (surface === "editor") return [probe];
  return [...(await load())];
}
