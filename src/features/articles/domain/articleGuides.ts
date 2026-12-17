import { PSYCHOACTIVE_SUMMARY_DEFINITIONS } from "@/features/psychoactive-summaries/summaryDefinitions";
import { msg } from "@/i18n/messages";
import type { ArticleGuideLink, ClassGuides, ClassSummaryLink } from "./articleGuideLinks";

export {
  articleHref,
  buildSummaryCaption,
  resolveSubstanceGuide,
  type ArticleGuideLink,
  type ClassGuides,
  type ClassSummaryLink,
  type SummaryCaption,
} from "./articleGuideLinks";

export type GuideClass = "psychedelic" | "dissociative" | "deliriant";

function summariesForClass(guideClass: GuideClass): readonly ClassSummaryLink[] {
  return PSYCHOACTIVE_SUMMARY_DEFINITIONS.filter(
    (definition) => definition.key === guideClass || definition.key.startsWith(`${guideClass}-`),
  ).map(({ path, title }) => ({ href: path, title }));
}

export const PSYCHEDELIC_INTENSITY_SCALE: ArticleGuideLink = {
  slug: "psychedelic-intensity-scale",
  title: msg("Psychedelic Intensity Scale"),
  description: msg("Seven levels from threshold to ego death"),
};

export const DISSOCIATIVE_INTENSITY_SCALE: ArticleGuideLink = {
  slug: "dissociative-intensity-scale",
  title: msg("Dissociative Intensity Scale"),
  description: msg("Six levels of disconnection, including holes and voids"),
};

export const ARTICLE_GUIDES_BY_CLASS: Record<GuideClass, ClassGuides> = {
  psychedelic: {
    label: msg("Psychedelics"),
    scale: PSYCHEDELIC_INTENSITY_SCALE,
    guides: [
      {
        slug: "dmt",
        title: msg("DMT"),
        description: msg("Stages of the experience and a six-level intensity model"),
        substanceSlugs: ["dmt"],
      },
    ],
    summaries: summariesForClass("psychedelic"),
  },
  dissociative: {
    label: msg("Dissociatives"),
    scale: DISSOCIATIVE_INTENSITY_SCALE,
    guides: [
      {
        slug: "dxm",
        title: msg("DXM"),
        description: msg("Plateaus, dosing tiers, and the dissociative experience end to end"),
        substanceSlugs: ["dextromethorphan"],
      },
    ],
    summaries: summariesForClass("dissociative"),
    categoryHref: "/effects/category/disconnective-effects",
  },
  deliriant: {
    label: msg("Deliriants"),
    guides: [],
    summaries: summariesForClass("deliriant"),
  },
};

export const GUIDE_CLASSES = Object.keys(ARTICLE_GUIDES_BY_CLASS) as GuideClass[];

export function resolveGuideClass(psychoactiveClasses: readonly string[]): GuideClass | undefined {
  for (const raw of psychoactiveClasses) {
    const value = raw.trim().toLowerCase();
    if (!value) continue;
    const match = GUIDE_CLASSES.find((guideClass) => value.includes(guideClass));
    if (match) return match;
  }
  return undefined;
}
