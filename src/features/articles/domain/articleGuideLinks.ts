import type { Translate } from "@/i18n/messages";

export interface ArticleGuideLink {
  slug: string;
  title: string;
  description: string;
  substanceSlugs?: readonly string[];
}

export interface ClassSummaryLink {
  href: string;
  title: string;
}

export interface ClassGuides {
  label: string;
  scale?: ArticleGuideLink;
  guides: readonly ArticleGuideLink[];
  summaries: readonly ClassSummaryLink[];
  categoryHref?: string;
}

export function articleHref(slug: string): string {
  return `/articles/${slug}`;
}

export function resolveSubstanceGuide(
  guides: ClassGuides,
  substanceSlug: string | undefined,
): ArticleGuideLink | undefined {
  if (!substanceSlug) return undefined;

  return guides.guides.find((guide) => guide.substanceSlugs?.includes(substanceSlug));
}

export interface SummaryCaption {
  groupLabel?: string;
  entries: readonly ClassSummaryLink[];
}

export function buildSummaryCaption(t: Translate, guides: ClassGuides): SummaryCaption {
  if (guides.summaries.length <= 1) {
    return { entries: guides.summaries };
  }

  return {
    groupLabel: t("Effects of {{class}}", { class: t(guides.label).toLowerCase() }),
    entries: guides.summaries.map((summary) => {
      const segments = summary.href.split("/").filter(Boolean);

      return { href: summary.href, title: segments[segments.length - 1] ?? summary.title };
    }),
  };
}
