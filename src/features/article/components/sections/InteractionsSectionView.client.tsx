"use client";

import { useEditSlots } from "../../EditSlots";
import { ArticleDetailChip } from "./ArticleDetailChip";
import { Icon, type IconName } from "@/components/common/Icon";
import { ArticleSection } from "@/components/common/ArticleSection";
import { SUBSTANCE_SECTION_ICONS } from "@/schema/substance/sectionManifest";
import { memo, useState, type ReactNode } from "react";
import { msg, useT } from "@/i18n/client";
import { substanceIconName } from "@/utils/josieIcons";

const SOURCE = {
  href: "https://combo.tripsit.me/",
  label: "TripSit",
  faviconSrc: "/favicons/tripsit.png",
};

export interface InteractionRow {
  substance: string;
  substanceSlug: string;
  rationale: ReactNode | null;
  hasPublicRoute: boolean;
}
export interface InteractionGroup {
  key: string;
  label: string;
  icon: IconName;
  borderClass: string;
  bgClass: string;
  iconClass: string;
  priority?: string;
  definition: string;
  rows: InteractionRow[];
}
export interface InteractionsSectionViewProps {
  groups: InteractionGroup[];
  onSelectInteraction?: (substance: string) => void;
}

function InteractionBadge({
  item,
  onSelectInteraction,
}: {
  item: InteractionRow;
  onSelectInteraction?: (substance: string) => void;
}) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const { substance, substanceSlug, hasPublicRoute, rationale } = item;
  return (
    <ArticleDetailChip
      name={substance}
      href={hasPublicRoute ? `/${substanceSlug}` : null}
      onNavigate={
        onSelectInteraction ? () => onSelectInteraction(substance) : undefined
      }
      expanded={expanded}
      expandedIcon={expanded ? substanceIconName(substance) : undefined}
      onToggle={() => setExpanded((value) => !value)}
      toggleLabel={
        expanded
          ? t("Collapse {{substance}} interaction rationale", { substance })
          : t("Expand {{substance}} interaction rationale", { substance })
      }
      keepMounted
    >
      {rationale && (
        <p className="theme-text-secondary text-sm leading-relaxed">
          {rationale}
        </p>
      )}
    </ArticleDetailChip>
  );
}

export function InteractionsSourceFooter({
  elsewhere = false,
}: {
  elsewhere?: boolean;
}) {
  const t = useT();
  return (
    <ArticleSection.SourceFooter
      source={{
        ...SOURCE,
        prefix: t(elsewhere ? msg("Check") : msg("Data from")),
      }}
    />
  );
}

export const InteractionsSectionView = memo(function InteractionsSectionView({
  groups,
  onSelectInteraction,
}: InteractionsSectionViewProps) {
  const t = useT();
  const field = useEditSlots()?.field;
  return (
    <ArticleSection
      id="interactions"
      icon={SUBSTANCE_SECTION_ICONS.interactions}
      heading={t("Interactions")}
      headerClassName="theme-accent-icon-scope"
    >
      <div className="theme-interaction-groups flex flex-col gap-4">
        {groups.map((group) => (
          <div
            key={group.key}
            className={`theme-interaction-group grid gap-y-2 rounded-card p-4 wrap-anywhere ${group.borderClass} ${group.bgClass}`}
          >
            <div className="theme-interaction-heading flex flex-wrap items-center justify-between gap-2">
              <h3 className="theme-text-primary flex items-center gap-2 font-semibold">
                <Icon icon={group.icon} size={20} className={`shrink-0 ${group.iconClass}`} />
                {t(group.label)}
              </h3>
              {group.priority ? (
                <span className="theme-interaction-severity-badge-danger inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[length:var(--type-size-chip-label)] font-semibold">
                  <Icon icon="lucide:shield-alert" size={14} className="shrink-0" />
                  {t(group.priority)}
                </span>
              ) : null}
            </div>
            <p className="theme-text-secondary text-sm leading-relaxed">
              {t(group.definition)}
            </p>
            <div className="mt-1 flex min-w-0 flex-wrap gap-2">
              {group.rows.map((item, index) => field ? (
                <div key={index} className="min-w-0 w-full text-sm">
                  {field(`interactions.${group.key}[${index}]`, null, "div")}
                </div>
              ) : (
                <InteractionBadge
                  key={item.substance + index}
                  item={item}
                  onSelectInteraction={onSelectInteraction}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <InteractionsSourceFooter />
    </ArticleSection>
  );
});
