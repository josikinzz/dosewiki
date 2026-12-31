"use client";

import { memo, useId, useState } from "react";
import {
  ExpandButton,
  ExpandIndicator,
} from "@/components/common/ExpandButton";
import {
  ArticleSection,
  ArticleSubsectionCard,
} from "@/components/common/ArticleSection";
import { Icon } from "@/components/common/Icon";
import { useEditSlots } from "../../EditSlots";
import { useArticleEdit } from "../../editing";
import { SUBSTANCE_SECTION_ICONS } from "@/schema/substance/sectionManifest";
import { useT } from "@/i18n/client";
import type {
  HistoryCultureViewModel,
  HistorySectionViewModel,
  HistorySubsectionViewModel,
} from "./historyCultureModel";

const proseClass =
  "text-sm text-dose-text-secondary whitespace-pre-wrap leading-relaxed wrap-anywhere";

function NotableIndividualCard({
  individual,
}: {
  individual: HistorySubsectionViewModel;
}) {
  const panelId = useId();
  const [isExpanded, setExpanded] = useState(false);
  return (
    <ArticleSubsectionCard padding="none">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={isExpanded}
        aria-controls={panelId}
        className="theme-focus-ring flex w-full items-center gap-3 rounded-card p-3 text-start hover:text-dose-accent-strong"
      >
        <span className="theme-author-avatar-placeholder theme-public-card-subtle flex size-10 shrink-0 items-center justify-center rounded-full border">
          <Icon icon="lucide:user" size={20} className="theme-icon-muted" />
        </span>
        <span className="min-w-0 flex-1 font-medium wrap-anywhere">
          {individual.heading}
        </span>
        <ExpandIndicator isExpanded={isExpanded} />
      </button>
      <div id={panelId} hidden={!isExpanded}>
        <p className={`${proseClass} theme-reveal-enter px-3 pb-3`}>
          {individual.content}
        </p>
      </div>
    </ArticleSubsectionCard>
  );
}

function HistoryHeading({ entry }: { entry: HistorySectionViewModel | HistorySubsectionViewModel }) {
  const field = useEditSlots()?.field;
  if (!field) return entry.heading;
  const match = /^history-(?:section|individual)-(\d+)(?:-(\d+))?$/.exec(entry.id);
  if (!match) return entry.heading;
  const section = `history_culture.sections[${match[1]}]`;
  const path = match[2] ? `${section}.subsections[${match[2]}].heading` : `${section}.heading`;
  return field(path, entry.heading);
}

function HistorySubsections({ section }: { section: HistorySectionViewModel }) {
  if (section.subsections.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      {section.subsections.map((subsection) =>
        section.isNotableIndividuals ? (
          <NotableIndividualCard key={subsection.id} individual={subsection} />
        ) : (
          <div key={subsection.id}>
            <h4 className="mb-1 font-medium text-dose-text-secondary">
              <HistoryHeading entry={subsection} />
            </h4>
            <p className={proseClass}>{subsection.content}</p>
          </div>
        ),
      )}
    </div>
  );
}

function HistoryGroup({ section }: { section: HistorySectionViewModel }) {
  return (
    <ArticleSection.Group
      heading={<HistoryHeading entry={section} />}
      icon={section.icon}
      spacing="compact"
    >
      {section.hasContent && <p className={proseClass}>{section.fullContent}</p>}
      <HistorySubsections section={section} />
    </ArticleSection.Group>
  );
}

export const HistoryCultureSectionView = memo(
  function HistoryCultureSectionView({
    model,
  }: {
    model: HistoryCultureViewModel;
  }) {
    const t = useT();
    const panelId = useId();
    const [isExpanded, setIsExpanded] = useState(false);
    const [first, ...later] = model.sections;
    const opening = first ?? model.freeform;
    // Editors need a single field and the original marker ordinals.
    const reader = useEditSlots();
    const excerpt = useArticleEdit() || reader?.field ? undefined : opening?.excerpt;
    // Biographies follow the narrative in reading order at every width.
    const chapters = later.filter((section) => !section.isNotableIndividuals);
    const people = later.filter((section) => section.isNotableIndividuals);
    const hasChapters = !!(excerpt || first?.subsections.length || chapters.length);

    return (
      <ArticleSection
        id="history-culture"
        icon={SUBSTANCE_SECTION_ICONS["history-culture"]}
        heading={t("History & Culture")}
      >
        {model.overview && <p className={proseClass}>{model.overview}</p>}
        {first && (
          <ArticleSection.SubsectionHeader
            heading={<HistoryHeading entry={first} />}
            icon={first.icon}
          />
        )}
        {(first?.hasContent || model.freeform) && (
          <p className={proseClass}>
            {excerpt?.preview ?? opening?.fullContent}
          </p>
        )}
        {(hasChapters || people.length > 0) && (
          <>
            <div className="flex justify-center">
              <ExpandButton
                variant="card"
                label={t("Full history")}
                ariaControls={panelId}
                isExpanded={isExpanded}
                onToggle={() => setIsExpanded((value) => !value)}
              />
            </div>
            <div id={panelId} hidden={!isExpanded} className="theme-history-details">
              {hasChapters && (
                <div className="theme-history-narrative min-w-0 space-y-5">
                  {excerpt && <p className={proseClass}>{excerpt.continuation}</p>}
                  {first && <HistorySubsections section={first} />}
                  {chapters.map((section) => (
                    <HistoryGroup key={section.id} section={section} />
                  ))}
                </div>
              )}
              {people.length > 0 && (
                <div className="min-w-0 space-y-5">
                  {people.map((section) => (
                    <HistoryGroup key={section.id} section={section} />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </ArticleSection>
    );
  },
);
