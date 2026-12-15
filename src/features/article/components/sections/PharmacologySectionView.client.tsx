"use client";

import { useEditSlots } from "../../EditSlots";

import { SmartLink } from "@/components/common/SmartLink";
import { ExpandButton } from "@/components/common/ExpandButton";
import { Icon, type IconName } from "@/components/common/Icon";
import {
  ArticleSection,
  ArticleSubsectionCard,
} from "@/components/common/ArticleSection";
import { cn } from "@/lib/utils";
import { SUBSTANCE_SECTION_ICONS } from "@/schema/substance/sectionManifest";
import { isPlainLeftClick } from "@/utils/navigation";
import { Fragment, memo, useId, useState, type MouseEvent, type ReactNode } from "react";
import { useT } from "@/i18n/client";

export interface PharmacologyBindingRow {
  site: string;
  activity: string;
  qualifier?: string;
  mechanismLink?: { href: string; baseSlug: string; qualifierSlug?: string };
  affinity: string;
  efficacy: string;
}

export interface PharmacologyMetaboliteRow {
  name: string;
  abbreviation?: string;
  qualifications: string[];
  status?: "active" | "inactive";
}

export interface PharmacologySectionViewProps {
  hasSummary: boolean;
  hasPharmacodynamics: boolean;
  hasPharmacokinetics: boolean;
  pharmacodynamicsContent: ReactNode;
  missingPharmacodynamicsSlot: ReactNode;
  pharmacokineticsContent: ReactNode;
  missingPharmacokineticsSlot: ReactNode;
  halfLifeContent: ReactNode;
  bindingRows: PharmacologyBindingRow[];
  bindingTitleAdornment: ReactNode;
  metaboliteRows: PharmacologyMetaboliteRow[];
  metaboliteTitleAdornment: ReactNode;
  subsectionGapNotice: ReactNode;
  onSelectMechanism?: (slug: string, qualifier?: string) => void;
}

const proseClass = "flow-root text-sm wrap-anywhere";

// A few rows can open in place. Longer tables get their own row when paired.
const INLINE_ROW_LIMIT = 3;

function PharmacologyGroup({
  heading,
  icon,
  children,
  tableIcon,
  title,
  ariaLabel,
  citations,
  rows,
  defaultExpanded,
}: {
  heading: string;
  icon: IconName;
  children: ReactNode;
  tableIcon: IconName;
  title: string;
  ariaLabel: string;
  citations: ReactNode;
  rows: ReactNode[];
  defaultExpanded: boolean;
}) {
  const t = useT();
  const panelId = useId();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const longTable = rows.length > INLINE_ROW_LIMIT;

  return (
    <section className={cn("min-w-0", longTable && "theme-pharmacology-long")}>
      <div className="theme-pharmacology-summary min-w-0 space-y-2.5">
        <ArticleSection.SubsectionHeader heading={heading} icon={icon} />
        {children}
        {rows.length > 0 && (
          <div data-expandable-toggle="" className="flex">
            <ExpandButton
              variant="count"
              className="gap-2 px-3.5 py-1.5"
              count={rows.length}
              isExpanded={expanded}
              onToggle={() => setExpanded((open) => !open)}
              ariaControls={panelId}
              ariaLabel={
                expanded
                  ? t("Collapse {{base}}", { base: ariaLabel })
                  : t("Expand {{base}}", { base: ariaLabel })
              }
            >
              <Icon
                icon={tableIcon}
                size={15}
                className="shrink-0 theme-icon-muted"
              />
              <span className="theme-text-primary min-w-0 font-semibold">
                {title}
              </span>
            </ExpandButton>
          </div>
        )}
      </div>
      {rows.length > 0 && (
        <div
          data-expandable-rest=""
          id={panelId}
          hidden={!expanded}
          className="mt-3"
        >
          <ArticleSubsectionCard
            role="group"
            aria-label={title}
            padding="xs"
            className="space-y-1 wrap-anywhere max-sm:p-1.5"
          >
            {longTable && (
              <h4 className="theme-pharmacology-caption px-3 py-1 text-sm font-semibold">
                {title}
              </h4>
            )}
            {expanded && (
              <div
                role="table"
                aria-label={title}
                className="theme-pharmacology-rows space-y-1"
              >
                {rows}
              </div>
            )}
            {/* A return link can reopen the table even while its rows are hidden. */}
            <div className="px-3 text-end text-sm empty:hidden">
              {citations}
            </div>
          </ArticleSubsectionCard>
        </div>
      )}
    </section>
  );
}

export const PharmacologySectionView = memo(function PharmacologySectionView(
  props: PharmacologySectionViewProps,
) {
  const t = useT();
  const renderMechanismPart = (row: PharmacologyBindingRow, text: string) => {
    const className =
      "theme-focus-ring font-medium theme-text-primary transition-colors";
    if (!row.mechanismLink) return <span className={className}>{text}</span>;
    const onClick = props.onSelectMechanism
      ? (event: MouseEvent<HTMLAnchorElement>) => {
          if (!isPlainLeftClick(event)) return;
          event.preventDefault();
          props.onSelectMechanism?.(
            row.mechanismLink!.baseSlug,
            row.mechanismLink!.qualifierSlug,
          );
        }
      : undefined;
    return (
      <SmartLink
        href={row.mechanismLink.href}
        className={className}
        onClick={onClick}
      >
        {text}
      </SmartLink>
    );
  };

  const field = useEditSlots()?.field;
  const bindingNodes = props.bindingRows.map((row, idx) => (
    <div
      key={idx}
      role="row"
      className={cn(
        "theme-pharmacology-table-row flex flex-col items-start gap-1 rounded-control px-2 py-2 text-sm sm:flex-row sm:px-3 sm:items-center sm:justify-between sm:gap-3",
        idx % 2 === 1 && "theme-pharmacology-table-row-alt",
      )}
    >
      {/* Spaces between flex items render nothing but keep the row's text apart. */}
      <div
        role="rowheader"
        className="flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:w-auto"
      >
        {row.site && renderMechanismPart(row, row.site)}{" "}
        {row.activity && renderMechanismPart(row, row.activity)}{" "}
        {row.qualifier && (
          <span className="theme-receptor-qualifier-badge min-w-0 wrap-anywhere rounded-full px-1.5 py-0.5 text-xs font-medium theme-accent-emphasis">
            {row.qualifier}
          </span>
        )}
      </div>{" "}
      {(row.affinity || row.efficacy) && (
        <div
          role="cell"
          className="flex w-full min-w-0 flex-col items-start gap-0.5 sm:w-auto sm:items-end sm:text-right"
        >
          {row.affinity && (
            <span className="wrap-anywhere font-mono text-xs theme-text-secondary">
              {field?.(`pharmacology.binding_sites[${idx}].affinity`, row.affinity) ?? row.affinity}
            </span>
          )}{" "}
          {row.efficacy && (
            <span className="wrap-anywhere text-xs theme-text-secondary">
              {field?.(`pharmacology.binding_sites[${idx}].efficacy`, row.efficacy) ?? row.efficacy}
            </span>
          )}
        </div>
      )}
    </div>
  ));
  const metaboliteNodes = props.metaboliteRows.map((row, idx) => {
    const content = (
      <div
        role="row"
        className={cn(
          "theme-pharmacology-table-row flex flex-col items-start gap-1 rounded-control px-2 py-2 text-sm sm:flex-row sm:px-3 sm:items-center sm:justify-between sm:gap-3",
          idx % 2 === 1 && "theme-pharmacology-table-row-alt",
        )}
      >
        <span role="rowheader" className="min-w-0 theme-text-secondary">
          {row.name}
        </span>{" "}
        {(row.abbreviation || row.status || row.qualifications.length > 0) && (
          <div
            role="cell"
            className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:justify-end"
          >
            {row.abbreviation && (
              <span className="wrap-anywhere font-mono text-xs theme-text-secondary">
                {row.abbreviation}
              </span>
            )}{" "}
            {row.qualifications.length > 0 && (
              <span className="text-xs theme-text-subtle">
                {row.qualifications.join(", ")}
              </span>
            )}{" "}
            {row.status === "active" && (
              <span className="theme-metabolite-status-badge theme-metabolite-status-badge-active whitespace-nowrap rounded-full px-1.5 py-0.5 text-xs font-medium">
                {t("active")}
              </span>
            )}
            {row.status === "inactive" && (
              <span className="theme-metabolite-status-badge theme-metabolite-status-badge-inactive whitespace-nowrap rounded-full px-1.5 py-0.5 text-xs font-medium theme-text-faint">
                {t("inactive")}
              </span>
            )}
          </div>
        )}
      </div>
    );
    return <Fragment key={idx}>{field?.(`pharmacology.metabolites[${idx}]`, content, "div") ?? content}</Fragment>;
  });

  return (
    <ArticleSection
      id="pharmacology"
      icon={SUBSTANCE_SECTION_ICONS.pharmacology}
      heading={t("Pharmacology")}
    >
      <div className="theme-pharmacology-measure">
        <div
          className="theme-pharmacology-groups"
          data-paired={
            props.hasSummary && props.hasPharmacokinetics ? "" : undefined
          }
        >
          {props.hasPharmacodynamics ? (
            <PharmacologyGroup
              heading={t("Pharmacodynamics")}
              icon="lucide:brain-circuit"
              tableIcon="pharmacology:binding-sites"
              title={t("Binding Sites")}
              ariaLabel={t("binding sites")}
              defaultExpanded={!props.hasSummary}
              rows={bindingNodes}
              citations={props.bindingTitleAdornment}
            >
              {props.hasSummary && (
                <div className={proseClass}>
                  {props.pharmacodynamicsContent}
                </div>
              )}
              {props.missingPharmacodynamicsSlot}
            </PharmacologyGroup>
          ) : (
            props.missingPharmacodynamicsSlot
          )}
          {props.hasPharmacokinetics ||
          props.halfLifeContent ||
          metaboliteNodes.length ? (
            <PharmacologyGroup
              heading={t("Pharmacokinetics")}
              icon="pharmacology:metabolism"
              tableIcon="pharmacology:metabolites"
              title={t("Metabolites")}
              ariaLabel={t("metabolites")}
              defaultExpanded={!props.hasPharmacokinetics}
              rows={metaboliteNodes}
              citations={props.metaboliteTitleAdornment}
            >
              {props.hasPharmacokinetics && (
                <div className={proseClass}>
                  {props.pharmacokineticsContent}
                </div>
              )}
              {props.missingPharmacokineticsSlot}
              {props.halfLifeContent && (
                <ArticleSection.InfoCard
                  icon="lucide:trending-down"
                  title={t("Half-life")}
                  variant="subtle"
                  padding="sm"
                >
                  <div className={proseClass}>{props.halfLifeContent}</div>
                </ArticleSection.InfoCard>
              )}
              {props.subsectionGapNotice}
            </PharmacologyGroup>
          ) : (
            <>
              {props.missingPharmacokineticsSlot}
              {props.subsectionGapNotice}
            </>
          )}
        </div>
      </div>
    </ArticleSection>
  );
});
