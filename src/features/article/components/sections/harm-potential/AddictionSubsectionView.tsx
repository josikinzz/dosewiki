import type { ReactNode } from "react";
import { Icon } from "@/components/common/Icon";
import { ArticleSectionGroup } from "@/components/common/ArticleSection";
import type { Translate } from "@/i18n/messages";
import type { NormalizedHarmPotential } from "./HarmPotentialUtils";
import { RiskLevelBadge } from "./HarmPotentialBadges";

export type AddictionSubsectionItem = {
  level: NormalizedHarmPotential["addiction"]["psychological"]["level"];
  content: ReactNode;
};

export interface AddictionSubsectionViewProps {
  psychological?: AddictionSubsectionItem;
  physical?: AddictionSubsectionItem;
}

export function AddictionSubsectionViewMarkup({
  psychological,
  physical,
  t,
}: AddictionSubsectionViewProps & { t: Translate }) {
  if (!psychological && !physical) return null;
  return (
    <ArticleSectionGroup
      heading={t("Addiction & Dependence")}
      icon="jam:repeat"
      spacing="compact"
      headingClassName="text-lg font-bold leading-7 tracking-tight sm:text-xl sm:leading-8"
      iconClassName="scale-110"
    >
      <div className="theme-safety-cards">
        <div className="theme-safety-grid">
          {[
            {
              item: psychological,
              icon: "risk:psychological-dependence",
              name: t("Psychological"),
            },
            {
              item: physical,
              icon: "risk:physical-dependence",
              name: t("Physical"),
            },
          ].map(
            ({ item, icon, name }) =>
              item && (
                <section key={icon} className="min-w-0 wrap-anywhere">
                  <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h4 className="theme-text-secondary flex min-w-0 items-center gap-1.5 font-semibold leading-snug wrap-anywhere">
                      <Icon
                        icon={icon}
                        size={16}
                        className="theme-icon-accent shrink-0"
                      />
                      {name}
                    </h4>
                    <RiskLevelBadge level={item.level} t={t} />
                  </div>
                  {item.content}
                </section>
              ),
          )}
        </div>
      </div>
    </ArticleSectionGroup>
  );
}
