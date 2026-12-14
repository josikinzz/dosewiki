"use client";

import type { ReactNode } from "react";
import { useT } from "@/i18n/client";
import { msg } from "@/i18n/messages";
import { ArticleCitationList } from "@/components/common/ArticleCitationList";
import { ArticleSection } from "@/components/common/ArticleSection";
import { ReferenceCitationList } from "@/components/common/ReferenceList";
import { projectEffectCitations, type RawEffectCitation } from "@/lib/citationProjection";
import { useEffectCitationBacklinks } from "./useEffectCitationBacklinks";

interface ExternalLink {
  url: string;
  title: string;
}

interface SeeAlso {
  location: string;
  title: string;
}

interface EffectCitationsSectionProps {
  id?: string;
  citations?: RawEffectCitation[];
  externalLinks?: ExternalLink[];
  seeAlso?: SeeAlso[];
  linkableEffectSlugs?: readonly string[];
}

type CitationGroup = { key: string; icon: string; title: string; content: ReactNode };

export function EffectCitationsSection({
  id = "sources",
  citations = [],
  externalLinks = [],
  seeAlso = [],
  linkableEffectSlugs,
}: EffectCitationsSectionProps) {
  const t = useT();
  const projection = projectEffectCitations({
    citations,
    externalLinks,
    seeAlso,
    expandedReferences: true,
  });
  const { internalRelatedLinks, externalLinks: projectedExternalLinks, references } = projection;
  const backlinks = useEffectCitationBacklinks(id, references.items.length > 0);
  const linkableEffectSlugSet = linkableEffectSlugs ? new Set(linkableEffectSlugs) : null;
  const relatedLinks = internalRelatedLinks.items.filter((item) => {
    const match = item.url.match(/^\/effects\/([^/]+)$/);
    return !match || !linkableEffectSlugSet || linkableEffectSlugSet.has(match[1]);
  });

  // Cited papers lead and keep their numbers. Related reading follows
  // unnumbered, so a reader never confuses it with a citation.
  const groups: CitationGroup[] = [];
  if (references.items.length > 0) {
    groups.push({
      key: "citations",
      icon: "codicon:references",
      title: t("Citations"),
      content: <ReferenceCitationList citations={references.items} referenceBacklinks={backlinks} />,
    });
  }
  if (relatedLinks.length > 0) {
    groups.push({
      key: "see-also",
      icon: "lucide:link",
      title: t(internalRelatedLinks.title),
      content: (
        <ul className="flex list-none flex-wrap gap-x-1.5 gap-y-1 p-0 text-sm">
          {relatedLinks.map((item, index) => (
            <li key={item.url} className="inline">
              <a
                href={item.url}
                className="text-dose-accent hover:text-dose-accent-strong transition-colors"
              >
                {item.label}
              </a>
              {index < relatedLinks.length - 1 && (
                <span className="text-dose-text-ghost ml-1.5">&middot;</span>
              )}
            </li>
          ))}
        </ul>
      ),
    });
  }
  if (projectedExternalLinks.items.length > 0) {
    groups.push({
      key: "external-links",
      icon: "lucide:library",
      title: t(projectedExternalLinks.title),
      content: (
        <ArticleCitationList
          citations={projectedExternalLinks.items}
          showNumbers={false}
          truncateLabels={false}
        />
      ),
    });
  }

  if (groups.length === 0) {
    return null;
  }

  const cited = references.items.length > 0;
  return (
    <ArticleSection
      id={id}
      icon={cited ? "lucide:list-ordered" : "lucide:book-open"}
      heading={t(cited ? msg("References") : msg("Further Reading"))}
      spacing="effect"
    >
      {groups.map((group, index) => (
        <ArticleSection.Group
          key={group.key}
          icon={group.icon}
          heading={group.title}
          className={index === 0 ? undefined : "pt-3"}
          spacing="compact"
        >
          {group.content}
        </ArticleSection.Group>
      ))}
    </ArticleSection>
  );
}
