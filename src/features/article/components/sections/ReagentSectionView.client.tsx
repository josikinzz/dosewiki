"use client";

import { useEditSlots } from "../../EditSlots";
import { buildFieldPath } from "@/data/schema/fieldPath";

import { memo, type ReactNode } from "react";
import { ExpandableList } from "@/components/common/ArticleExpandable";
import { ArticleSection } from "@/components/common/ArticleSection";
import { useT } from "@/i18n/client";
import {
  REAGENT_RESULT_NEUTRAL_COLOR,
  buildReagentResultGradient,
  buildReagentResultLabelGradient,
  parseReagentResultColors,
} from "@/lib/reagentPalette";
import {
  reagentDataToDisplayEntries,
  type ReagentDisplayEntry,
} from "@/lib/reagentTesting";
import { SUBSTANCE_SECTION_ICONS } from "@/schema/substance/sectionManifest";
import { useReagentData } from "@/hooks/useReagentData";

const COLLAPSED_LIMIT = 4;
const SHORT_CODES: Record<string, string> = {
  marquis: "MQ",
  mecke: "ME",
  mandelin: "MD",
  simon: "SM",
  robadope: "RB",
  froehde: "FR",
  liebermann: "LB",
  ehrlich: "EH",
  hofmann: "HM",
  folin: "FO",
  gallic: "GA",
  scott: "SC",
};

function ReagentRow({
  reagent,
  description,
}: {
  reagent: string;
  description: string;
}) {
  const t = useT();
  const field = useEditSlots()?.field;
  const colors = parseReagentResultColors(description);
  const gradient = buildReagentResultGradient(colors);
  const darkenedGradient = buildReagentResultLabelGradient(colors);
  const shortCode =
    SHORT_CODES[reagent.toLowerCase()] ?? reagent.slice(0, 2).toUpperCase();
  const isNoReaction =
    description.toLowerCase().includes("no reaction") ||
    description.toLowerCase().includes("no change") ||
    colors[0] === REAGENT_RESULT_NEUTRAL_COLOR;
  return (
    <div
      role="listitem"
      className="theme-reagent-swatch reagent-label-panel relative col-span-full grid min-h-11 grid-cols-subgrid overflow-hidden rounded-card @xl:min-h-12"
      style={{ background: darkenedGradient }}
    >
      <div className="theme-reagent-swatch-label-layer pointer-events-none absolute inset-0" />
      <span className="reagent-label-title relative z-10 min-w-0 self-center px-2.5 py-1.5 text-xs leading-tight font-semibold wrap-anywhere drop-shadow-[0_2px_4px_rgba(0,0,0,1)] @xl:px-4 @xl:text-sm">
        {reagent.charAt(0).toUpperCase() + reagent.slice(1)}{" "}
        <span className="reagent-label-code font-normal">({shortCode})</span>
      </span>{" "}
      <div
        className="reagent-spectrum-panel relative z-10 flex items-center justify-center"
        style={{ background: gradient }}
      >
        <div className="theme-reagent-swatch-spectrum-layer pointer-events-none absolute inset-0" />
        {isNoReaction ? (
          <span className="reagent-label-description-muted type-chip-label relative z-10 px-1.5 py-1 text-center wrap-anywhere drop-shadow-[0_2px_4px_rgba(0,0,0,1)]">
            {t("No reaction")}
          </span>
        ) : null}
      </div>{" "}
      {field ? <div className="relative col-span-full bg-[var(--theme-body-bg)] p-2 text-sm">
        {field(buildFieldPath("reagent_testing", reagent), t(description), "div")}
      </div> : <span className="sr-only">{t(description)}</span>}
    </div>
  );
}

export const ReagentSectionView = memo(function ReagentSectionView({
  entries,
  intro,
}: {
  entries: readonly ReagentDisplayEntry[];
  intro?: ReactNode;
}) {
  const t = useT();
  if (entries.length === 0) return null;
  return (
    <ArticleSection
      id="reagent-testing"
      icon={SUBSTANCE_SECTION_ICONS["reagent-testing"]}
      heading={t("Reagent Testing")}
    >
      {intro ?? (
        <p className="theme-text-muted text-sm leading-relaxed">
          {t("Expected colorimetric results for common reagent tests. Colours show the reaction change over 1–2 minutes.")}
        </p>
      )}
      <div className="flow-root">
        <ExpandableList
          ariaLabelBase={t("reagent results")}
          collapsedCount={Math.max(entries.length - COLLAPSED_LIMIT, 0)}
          id="reagent-results-list"
          items={entries}
          sliceRole="list"
          className="theme-reagent-results-panel @container space-y-0 rounded-panel p-3"
        >
          {({ items }) =>
            items.map((entry) => (
              <ReagentRow
                key={entry.key}
                reagent={entry.reagent}
                description={entry.description}
              />
            ))
          }
        </ExpandableList>
        <ArticleSection.SourceFooter
          source={{
            href: "https://protestkit.eu",
            prefix: t("Data from"),
            label: "PROtestkit.eu",
            faviconSrc: "/favicons/protestkit.png",
          }}
        />
      </div>
    </ArticleSection>
  );
});

export const ReagentSectionFallback = memo(function ReagentSectionFallback({
  lookupIdentifier,
  staticEntries,
  intro,
}: {
  lookupIdentifier: string;
  staticEntries: readonly ReagentDisplayEntry[];
  intro?: ReactNode;
}) {
  const t = useT();
  const { data, isLoading, isError } = useReagentData(
    staticEntries.length === 0 ? lookupIdentifier : "",
  );
  if (staticEntries.length === 0 && (isLoading || isError)) {
    return (
      <ArticleSection
        id="reagent-testing"
        icon={SUBSTANCE_SECTION_ICONS["reagent-testing"]}
        heading={t("Reagent Testing")}
      >
        {isError ? (
          <ArticleSection.State kind="error" />
        ) : (
          <ArticleSection.State
            kind="loading"
            title={t("Loading reagent data")}
            description={t("Expected colorimetric results are being prepared.")}
          />
        )}
      </ArticleSection>
    );
  }
  const entries =
    staticEntries.length > 0
      ? staticEntries
      : reagentDataToDisplayEntries(data);
  return <ReagentSectionView entries={entries} intro={intro} />;
});
