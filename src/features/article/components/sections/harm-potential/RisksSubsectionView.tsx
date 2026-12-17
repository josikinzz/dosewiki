import type { ReactNode } from "react";
import { ArticleSubsectionHeader } from "@/components/common/ArticleSection";
import type { Translate } from "@/i18n/messages";
import type { NormalizedHarmPotential } from "./HarmPotentialUtils";
import { RiskLevelBadge } from "./HarmPotentialBadges";

export type RiskSubsectionItem = {
  level: NormalizedHarmPotential["risks"]["psychosis"]["level"];
  content: ReactNode;
};
function RiskView({
  risk,
  kind,
  t,
}: {
  risk: RiskSubsectionItem;
  kind: "psychosis" | "seizure";
  t: Translate;
}) {
  const psychosis = kind === "psychosis";
  return (
    <section className="min-w-0 space-y-2 wrap-anywhere">
      <ArticleSubsectionHeader
        className="justify-start"
        icon={psychosis ? "risk:psychosis" : "risk:seizure"}
        heading={psychosis ? t("Psychosis Risk") : t("Seizure Risk")}
        headingClassName="text-lg font-bold leading-7 tracking-tight sm:text-xl sm:leading-8"
        iconClassName="scale-110"
      >
        <RiskLevelBadge level={risk.level} t={t} />
      </ArticleSubsectionHeader>
      {risk.content}
    </section>
  );
}
export function PsychosisRiskSubsectionViewMarkup({
  risk,
  t,
}: {
  risk: RiskSubsectionItem;
  t: Translate;
}) {
  return <RiskView risk={risk} kind="psychosis" t={t} />;
}
export function SeizureRiskSubsectionViewMarkup({
  risk,
  t,
}: {
  risk: RiskSubsectionItem;
  t: Translate;
}) {
  return <RiskView risk={risk} kind="seizure" t={t} />;
}
