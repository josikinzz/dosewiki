import type { IconName } from "@/components/common/Icon";
import {
  ARTICLE_GUIDES_BY_CLASS,
  DISSOCIATIVE_INTENSITY_SCALE,
  GUIDE_CLASSES,
  PSYCHEDELIC_INTENSITY_SCALE,
  articleHref,
  type ArticleGuideLink,
} from "@/features/articles/domain/articleGuides";
import { msg } from "@/i18n/messages";
import { publicHref } from "@/utils/publicHref";

interface LibraryItem { href: string;
title: string;
description?: string; }

interface LibraryLink { href: string;
label: string; }

interface LibraryGroup {
  label?: string;
  href?: string;
  note?: string;
  items: LibraryItem[];
}

export interface LibraryPanel {
  id: string;
  title: string;
  icon: IconName;
  blurb: string;
  groups: LibraryGroup[];
  footerLinks?: LibraryLink[];
}

function guideItem(guide: ArticleGuideLink): LibraryItem {
  return {
    href: articleHref(guide.slug),
    title: guide.title,
    description: guide.description,
  };
}

const CLASS_PAGE_DESCRIPTIONS = {
  psychedelic: msg("The visual, cognitive, and transpersonal effects the class shares"),
  dissociative: msg("The disconnective effects that define the class, from holes to voids"),
  deliriant: msg("Delirium and true hallucinations"),
} as const;

export const LIBRARY_PANELS: LibraryPanel[] = [
  {
    id: "intensity-scales",
    title: msg("Intensity scales"),
    icon: "lucide:gauge",
    blurb: msg(
      "How intensity, frequency, and duration are graded.",
    ),
    groups: [
      {
        items: [
          guideItem(PSYCHEDELIC_INTENSITY_SCALE),
          guideItem(DISSOCIATIVE_INTENSITY_SCALE),
          {
            href: articleHref("approximate-frequency-of-occurrence-scale"),
            title: msg("Approximate Frequency of Occurrence Scale"),
            description: msg("How likely a listed effect is to occur, from rare to universal"),
          },
          {
            href: articleHref("duration-terminology-explanation"),
            title: msg("Duration Terminology Explanation"),
            description: msg("Onset, come up, peak, offset, and after effects, defined"),
          },
        ],
      },
    ],
    footerLinks: [
      { href: ARTICLE_GUIDES_BY_CLASS.psychedelic.summaries[0].href, label: msg("Psychedelic effects") },
      { href: ARTICLE_GUIDES_BY_CLASS.dissociative.summaries[0].href, label: msg("Dissociative effects") },
      ...(ARTICLE_GUIDES_BY_CLASS.dissociative.categoryHref
        ? [{ href: ARTICLE_GUIDES_BY_CLASS.dissociative.categoryHref, label: msg("Disconnective effects") }]
        : []),
    ],
  },
  {
    id: "dreaming-and-consciousness",
    title: msg("Dreaming and consciousness"),
    icon: "lucide:moon",
    blurb: msg(
      "States that arise without a substance, documented with the same vocabulary the index uses for drug-induced effects.",
    ),
    groups: [
      {
        items: [
          {
            href: articleHref("dreams"),
            title: msg("Dreams"),
            description: msg("The effects of the dream state broken into their subcomponents"),
          },
          {
            href: articleHref("lucid-dreaming"),
            title: msg("Lucid dreaming"),
            description: msg("Techniques for becoming aware inside a dream and steering it"),
          },
          {
            href: articleHref("meditation"),
            title: msg("Meditation"),
            description: msg("Practices that train the mind and the states they induce"),
          },
        ],
      },
    ],
    footerLinks: [
      { href: "/effects/dream-potentiation", label: msg("Dream potentiation") },
      { href: "/effects/dream-suppression", label: msg("Dream suppression") },
    ],
  },
  {
    id: "drug-guides",
    title: msg("Drug guides"),
    icon: "lucide:book-open-text",
    blurb: msg(
      "Detailed guides to single substances, with dosing tiers and intensity levels.",
    ),
    groups: GUIDE_CLASSES.flatMap((guideClass) => {
      const { guides, label } = ARTICLE_GUIDES_BY_CLASS[guideClass];
      return guides.length > 0 ? [{ label, href: publicHref.category(guideClass), items: guides.map(guideItem) }] : [];
    }),
  },
  {
    id: "drug-classes",
    title: msg("Drug classes"),
    icon: "lucide:layers",
    blurb: msg(
      "The effects that substances in each class share.",
    ),
    groups: GUIDE_CLASSES.map((guideClass) => {
      const { label, summaries } = ARTICLE_GUIDES_BY_CLASS[guideClass];
      return {
        label,
        href: publicHref.category(guideClass),
        note: CLASS_PAGE_DESCRIPTIONS[guideClass],
        items: summaries.map((summary) => ({ href: summary.href, title: summary.title })),
      };
    }),
  },
];

const ARTICLE_SUMMARIES = new Map(
  LIBRARY_PANELS.flatMap((panel) => panel.groups)
    .flatMap((group) => group.items)
    .map((item) => [item.href, item.description]),
);

/** The one-line summary the library gives an article, in English. */
export function articleSummary(slug: string): string | undefined {
  return ARTICLE_SUMMARIES.get(articleHref(slug));
}
