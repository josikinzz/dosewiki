import { memo } from "react";
import type { IconName } from "@/components/common/Icon";
import { effectIconName } from "@/utils/josieIcons";
import {
  IndexCard,
  IndexCardSection,
  IndexCardList,
  IndexCardListItem,
} from "@/components/common/IndexCard";
import { cn } from "@/lib/utils";

interface EffectLink {
  name: string;
  slug: string;
}

export interface PreparedParentSubcategory {
  key: string;
  title?: string;
  tags: string[];
  effects: EffectLink[];
  href?: string;
}

interface ParentCategoryCardProps {
  title: string;
  icon: IconName;
  subcategories: PreparedParentSubcategory[];
  totalEffects: number;
  effectHrefPrefix?: string;
  onSelectEffect?: (slug: string) => void;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  contentId?: string;
  titleHref?: string;
  onIconClick?: () => void;
  iconActiveState?: boolean;
  iconActionLabel?: string;
  toggleLabel?: string;
  deferOffscreen?: boolean;
}

export const ParentCategoryCard = memo(function ParentCategoryCard({
  title,
  icon,
  totalEffects,
  subcategories,
  effectHrefPrefix,
  onSelectEffect,
  expanded,
  onExpandedChange,
  contentId,
  titleHref,
  onIconClick,
  iconActiveState,
  iconActionLabel,
  toggleLabel,
  deferOffscreen = false,
}: ParentCategoryCardProps) {
  if (subcategories.length === 0) {
    return null;
  }
  const titledSubcategories = subcategories.filter((sub) => sub.title);
  const hasMultipleTitledSections = titledSubcategories.length > 1;

  return (
    <IndexCard
      title={title}
      icon={icon}
      count={totalEffects}
      expanded={expanded}
      onExpandedChange={onExpandedChange}
      contentId={contentId}
      titleHref={titleHref}
      onIconClick={onIconClick}
      iconActiveState={iconActiveState}
      iconActionLabel={iconActionLabel}
      toggleLabel={toggleLabel}
    >
      <div className={cn(hasMultipleTitledSections && "space-y-6", deferOffscreen && "theme-offscreen-defer -mt-1 pt-1")}>
        {subcategories.map((sub, idx) => (
          <IndexCardSection
            key={sub.key || sub.title || idx}
            title={sub.title}
            titleHref={sub.href}
            count={sub.effects.length}
            showDivider={hasMultipleTitledSections && idx > 0}
          >
            <IndexCardList>
              {sub.effects.map((effect) => (
                <IndexCardListItem
                  key={effect.slug}
                  label={effect.name}
                  icon={effectIconName(effect.slug)}
                  href={
                    effectHrefPrefix
                      ? `${effectHrefPrefix}${effect.slug}`
                      : undefined
                  }
                  slug={effect.slug}
                  onSelect={onSelectEffect}
                />
              ))}
            </IndexCardList>
          </IndexCardSection>
        ))}
      </div>
    </IndexCard>
  );
});
