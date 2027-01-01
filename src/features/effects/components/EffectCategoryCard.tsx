import { memo } from "react";
import type { IconName } from "@/components/common/Icon";
import {
  IndexCard,
  IndexCardList,
  IndexCardListItem,
  IndexCardSection,
} from "@/components/common/IndexCard";
import { publicHref } from "@/utils/publicHref";
import type { EffectIndexEntry } from "../pages/effectsIndexMembership";

export interface EffectCardSection {
  key: string;
  title?: string;
  href?: string;
  effects: EffectIndexEntry[];
}

interface EffectCategoryCardProps {
  title: string;
  titleHref?: string;
  icon: IconName;
  count: number;
  sections: EffectCardSection[];
  description?: string;
  effectHrefPrefix?: string;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  contentId?: string;
  toggleLabel?: string;
  deferOffscreen?: boolean;
}

// Matches the rows, headings and gaps IndexCard draws, so a list that has not
// painted yet already takes its real height and the page keeps its length.
function reservedListHeight(sections: EffectCardSection[]) {
  const rows = sections.reduce((total, section) => total + section.effects.length, 0);
  const headings = sections.filter((section) => section.title).length;
  const fixed = 4 + headings * 24 + Math.max(0, sections.length - 1) * 20;
  return `auto calc(${fixed}px + ${rows} * (max(var(--effect-row-min, 0px), 1.5 * var(--text-sm) + 1rem) + 2px))`;
}

export const EffectCategoryCard = memo(function EffectCategoryCard({
  title,
  sections,
  description,
  effectHrefPrefix,
  deferOffscreen,
  ...card
}: EffectCategoryCardProps) {
  const lists = sections.map((section) => (
    <IndexCardSection
      key={section.key}
      title={section.title}
      titleHref={section.href}
      parentTitle={title}
      count={section.effects.length}
    >
      <IndexCardList>
        {section.effects.map((effect) => (
          <IndexCardListItem
            key={effect.slug}
            label={effect.name}
            href={effectHrefPrefix ? `${effectHrefPrefix}${effect.slug}` : publicHref.effect(effect.slug)}
          />
        ))}
      </IndexCardList>
    </IndexCardSection>
  ));

  return (
    <IndexCard
      {...card}
      title={title}
      description={description}
      copySections={sections.map((section) => ({
        title: section.title,
        items: section.effects.map((effect) => effect.name),
      }))}
    >
      {deferOffscreen ? (
        <div
          className="theme-offscreen-defer -mt-1 pt-1 [@media(pointer:coarse)]:[--effect-row-min:2.75rem]"
          style={{ containIntrinsicBlockSize: reservedListHeight(sections) }}
        >
          {lists}
        </div>
      ) : lists}
    </IndexCard>
  );
});
