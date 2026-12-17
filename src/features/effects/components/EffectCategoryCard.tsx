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
      description={description && <span className="line-clamp-3 block">{description}</span>}
      copySections={sections.map((section) => ({
        title: section.title,
        items: section.effects.map((effect) => effect.name),
      }))}
    >
      {deferOffscreen ? <div className="theme-offscreen-defer -mt-1 pt-1">{lists}</div> : lists}
    </IndexCard>
  );
});
