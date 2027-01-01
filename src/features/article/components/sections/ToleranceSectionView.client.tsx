"use client";

import type { ReactNode } from "react";
import { ArticleSection } from "@/components/common/ArticleSection";
import type { IconName } from "@/components/common/Icon";
import { SUBSTANCE_SECTION_ICONS } from "@/schema/substance/sectionManifest";
import { useT } from "@/i18n/client";
import { ArticleDisclaimer } from "./ArticleDisclaimer";
import { SafetyMasonry } from "./harm-potential/SafetyMasonry";

export interface ToleranceCardViewModel {
  key: string;
  label: string;
  icon: IconName;
  content: ReactNode;
}

interface ToleranceSectionViewProps {
  cards: ToleranceCardViewModel[];
  emptySlots: ReactNode[];
  disclaimer: string;
}

export function ToleranceSectionView({
  cards,
  emptySlots,
  disclaimer,
}: ToleranceSectionViewProps) {
  const t = useT();
  return (
    <ArticleSection
      id="tolerance"
      icon={SUBSTANCE_SECTION_ICONS.tolerance}
      heading={t("Tolerance")}
    >
      <ArticleDisclaimer text={t(disclaimer)} />
      <div className="theme-safety-cards">
        <SafetyMasonry count={cards.length}>
          {cards.map(({ key, label, icon, content }) => (
            <ArticleSection.Group
              key={key}
              icon={icon}
              heading={t(label)}
              className="min-w-0 space-y-1 wrap-anywhere"
            >
              <div className="theme-text-secondary text-sm leading-relaxed">
                {content}
              </div>
            </ArticleSection.Group>
          ))}
        </SafetyMasonry>
      </div>
      {emptySlots}
    </ArticleSection>
  );
}
