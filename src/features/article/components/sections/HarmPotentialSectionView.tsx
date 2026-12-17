import type { ReactNode } from "react";
import { ArticleSection } from "@/components/common/ArticleSection";
import { SUBSTANCE_SECTION_ICONS } from "@/schema/substance/sectionManifest";
import type { Translate } from "@/i18n/messages";

export interface HarmPotentialSectionViewProps {
  summary?: ReactNode;
  children: ReactNode;
}

export function HarmPotentialSectionViewMarkup({
  summary,
  children,
  t,
}: HarmPotentialSectionViewProps & { t: Translate }) {
  return (
    <ArticleSection
      id="harm-potential"
      icon={SUBSTANCE_SECTION_ICONS["harm-potential"]}
      heading={t("Harm Potential")}
    >
      {summary}
      <div className="theme-harm-groups">{children}</div>
    </ArticleSection>
  );
}
