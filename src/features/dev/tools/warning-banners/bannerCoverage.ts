import {
  CITATION_OVERHAUL_BANNER_KEY_PREFIX,
  presetAppliesToSlug,
  resolveArticleBanners,
  resolveSuppressedBanners,
  WARNING_BANNER_TONES,
  type WarningBannerPreset,
  type WarningBannerTone,
} from "@/data/substanceWarningBanners";

type ToneCoverage = {
  listed: ReadonlySet<string>;
  sitewide: number;
}

export type BannerCoverage = {
  listed: ReadonlySet<string>;
  sitewide: number;
  byTone: Record<WarningBannerTone, ToneCoverage>;
};

export function summarizeBannerCoverage(
  presets: readonly WarningBannerPreset[],
): BannerCoverage {
  const listed = new Set<string>();
  let sitewide = 0;
  const byTone = Object.fromEntries(
    WARNING_BANNER_TONES.map((tone) => [tone, { listed: new Set<string>(), sitewide: 0 }]),
  ) as Record<WarningBannerTone, { listed: Set<string>; sitewide: number }>;

  for (const preset of presets) {
    if (!preset.enabled) {
      continue;
    }
    const tone = byTone[preset.tone];
    if (preset.allSubstances) {
      sitewide += 1;
      tone.sitewide += 1;
      continue;
    }
    for (const slug of preset.enabledSlugs) {
      listed.add(slug);
      tone.listed.add(slug);
    }
  }

  return { listed, sitewide, byTone };
}

export type ArticleChecks = ReadonlyMap<string, boolean | null>;

function isCitationBanner(preset: WarningBannerPreset) {
  return preset.key.startsWith(CITATION_OVERHAUL_BANNER_KEY_PREFIX);
}

export function articleStack(
  presets: readonly WarningBannerPreset[],
  slug: string,
  disclaimer: boolean | null | undefined,
) {
  const citations = presets.filter((preset) => isCitationBanner(preset) && presetAppliesToSlug(preset, slug));
  const eligible = disclaimer ? presets.filter((preset) => !isCitationBanner(preset)) : presets;
  return {
    visible: resolveArticleBanners(presets, slug, { showBetaDisclaimer: disclaimer === true }),
    hidden: resolveSuppressedBanners(eligible, slug),
    excluded: disclaimer ? citations : [],
    uncertain: disclaimer == null && citations.length > 0,
  };
}

export type CapSuppression = {
  byKey: Map<string, string[]>;
  slugs: string[];
  uncertain: Set<string>;
};

export function summarizeCapSuppression(
  presets: readonly WarningBannerPreset[],
  slugs: readonly string[],
  checks: ArticleChecks,
): CapSuppression {
  const result: CapSuppression = { byKey: new Map(), slugs: [], uncertain: new Set() };
  for (const slug of slugs) {
    const { hidden, uncertain } = articleStack(presets, slug, checks.get(slug));
    if (!hidden.length) continue;
    result.slugs.push(slug);
    if (uncertain || checks.get(slug) === null) result.uncertain.add(slug);
    for (const preset of hidden) {
      const articles = result.byKey.get(preset.key) ?? [];
      articles.push(slug);
      result.byKey.set(preset.key, articles);
    }
  }
  return result;
}

export function compareStacks(
  presets: readonly WarningBannerPreset[],
  proposed: WarningBannerPreset,
  slug: string,
  disclaimer: boolean | null | undefined,
) {
  const next = [...presets.filter((preset) => preset.key !== proposed.key), proposed];
  const before = articleStack(presets, slug, disclaimer);
  const after = articleStack(next, slug, disclaimer);
  const current = before.visible.map(({ key }) => key);
  const visible = after.visible.map(({ key }) => key);
  return {
    current,
    visible,
    displaced: current.filter((key) => key !== proposed.key && !visible.includes(key)),
    hidden: after.hidden.some(({ key }) => key === proposed.key),
    excluded: after.excluded.some(({ key }) => key === proposed.key),
    uncertain: before.uncertain || after.uncertain,
  };
}
