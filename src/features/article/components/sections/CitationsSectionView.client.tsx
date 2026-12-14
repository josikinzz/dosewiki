"use client";

import { useEffect, useMemo, useState } from "react";
import { ArticleCitationList } from "@/components/common/ArticleCitationList";
import { ArticleSection } from "@/components/common/ArticleSection";
import {
  assignCitationUseIds,
  getCitationUseId,
  ReferenceCitationList,
  type CitationBacklink,
} from "@/components/common/ReferenceList";
import { SUBSTANCE_SECTION_ICONS } from "@/schema/substance/sectionManifest";
import { useT } from "@/i18n/client";
import { msg } from "@/i18n/messages";
import type { CitationProjectionGroup } from "@/lib/citationProjection";

type SlimCitationGroup = Pick<
  CitationProjectionGroup,
  "role" | "title" | "items"
>;

type CitationGroupConfig = {
  group: SlimCitationGroup;
  icon: string;
  key: string;
};

export interface CitationsSectionViewProps {
  references: SlimCitationGroup;
  primarySources: SlimCitationGroup;
  furtherReading: SlimCitationGroup;
  /** Uses per reference id, counted from the article on the server. */
  initialUseCounts: Record<string, number>;
}

function CitationGroupContent({
  group,
  referenceBacklinks,
}: {
  group: SlimCitationGroup;
  referenceBacklinks?: Record<string, CitationBacklink[]>;
}) {
  if (group.role === "reference") {
    return (
      <ReferenceCitationList
        citations={group.items}
        referenceBacklinks={referenceBacklinks}
      />
    );
  }

  return <ArticleCitationList citations={group.items} truncateLabels={false} showNumbers={false} />;
}

function backlinksFromCounts(counts: Record<string, number>) {
  const backlinks: Record<string, CitationBacklink[]> = {};
  for (const [referenceId, count] of Object.entries(counts)) {
    backlinks[referenceId] = Array.from({ length: count }, (_, index) => ({
      href: `#${getCitationUseId(referenceId, index)}`,
      label: String(index + 1),
      occurrenceIndex: index,
      referenceId,
    }));
  }
  return backlinks;
}

function sameCounts(left: Record<string, number>, right: Record<string, number>) {
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => left[key] === right[key])
  );
}

/**
 * Starts from the server's counts. The page is scanned once, when the list
 * nears the viewport, so a return link is shown only for a passage that
 * exists. Backlink clicks resolve their marker on demand.
 */
function useReferenceBacklinks(
  hasReferences: boolean,
  initialUseCounts: Record<string, number>,
) {
  const [counts, setCounts] = useState(initialUseCounts);

  useEffect(() => {
    const sourceSection = document.getElementById("sources");
    if (!hasReferences || !sourceSection) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        const next = assignCitationUseIds(sourceSection);
        setCounts((previous) => (sameCounts(previous, next) ? previous : next));
      },
      { rootMargin: "800px 0px" },
    );
    observer.observe(sourceSection);
    return () => observer.disconnect();
  }, [hasReferences]);

  return useMemo(() => backlinksFromCounts(counts), [counts]);
}

export function CitationsSectionView({
  references,
  primarySources,
  furtherReading,
  initialUseCounts,
}: CitationsSectionViewProps) {
  const t = useT();
  const referenceBacklinks = useReferenceBacklinks(
    references.items.length > 0,
    initialUseCounts,
  );

  const groups: CitationGroupConfig[] = [
    { group: primarySources, icon: "lucide:library", key: "primary-sources" },
    {
      group: { ...references, title: msg("Citations") },
      icon: "codicon:references",
      key: "references",
    },
    { group: furtherReading, icon: "lucide:book-open", key: "further-reading" },
  ].filter(({ group }) => group.items.length > 0);

  if (groups.length === 0) return null;

  return (
    <ArticleSection
      id="sources"
      icon={SUBSTANCE_SECTION_ICONS.sources}
      heading={t("References")}
    >
      {groups.map(({ group, icon, key }, index) => (
        <ArticleSection.Group
          key={key}
          icon={icon}
          heading={t(group.title)}
          className={index > 0 ? "pt-3" : undefined}
          spacing="compact"
        >
          <CitationGroupContent
            group={group}
            referenceBacklinks={referenceBacklinks}
          />
        </ArticleSection.Group>
      ))}
    </ArticleSection>
  );
}
