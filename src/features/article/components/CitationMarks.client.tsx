"use client";

import type { ComponentPropsWithoutRef, MouseEvent } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useT } from "@/i18n/client";
import { findMarker, useFieldMarkers } from "@/features/article/editing/ArticleEditContext";
import { cn } from "@/lib/utils";
import {
  CITATION_LINK_CLASS_NAME,
  CITATION_NEEDED_CLASS_NAME,
  CITATION_SUP_CLASS_NAME,
  type CitationLink,
} from "./CitationMarks.shared";

export type { CitationLink } from "./CitationMarks.shared";

type CitationSupProps = Omit<
  ComponentPropsWithoutRef<"sup">,
  "children"
> & {
  citations: CitationLink[];
  linkClassName?: string;
  onCitationClick?: (citation: CitationLink, event: MouseEvent<HTMLAnchorElement>) => void;
};


export function CitationSup({
  className,
  citations,
  linkClassName,
  onCitationClick,
  ...props
}: CitationSupProps) {
  const t = useT();
  const fieldMarkers = useFieldMarkers();
  return (
    <sup
      className={cn(CITATION_SUP_CLASS_NAME, className)}
      {...props}
    >
      {citations.map((citation, index) => {
        const marker =
          fieldMarkers && citation.markerOrdinal !== undefined
            ? findMarker(fieldMarkers.markers, "cite", citation.markerOrdinal)
            : null;
        const citationClassName = cn(CITATION_LINK_CLASS_NAME, linkClassName);

        if (!fieldMarkers || !marker) {
          return (
            <a
              key={`${citation.href}-${citation.label}-${index}`}
              href={citation.href}
              data-reference-id={citation.referenceId}
              aria-label={t(citation.accessibleLabel, { number: citation.label })}
              title={citation.title}
              onClick={
                onCitationClick ? (event) => onCitationClick(citation, event) : undefined
              }
              className={citationClassName}
            >
              {citation.label}
            </a>
          );
        }

        return (
          <DropdownMenu key={`${citation.href}-${citation.label}-${index}`}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                data-citation-control
                data-reference-id={citation.referenceId}
                aria-label={t(citation.accessibleLabel, { number: citation.label })}
                title={citation.title}
                className={citationClassName}
              >
                {citation.label}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem asChild>
                <a
                  href={citation.href}
                  onClick={
                    onCitationClick
                      ? (event) => onCitationClick(citation, event)
                      : undefined
                  }
                >
                  Open reference
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => fieldMarkers.removeMarker(marker)}>
                Remove this citation
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        );
      })}
    </sup>
  );
}

export function CitationNeededMarker({ markerOrdinal }: { markerOrdinal?: number }) {
  const t = useT();
  const fieldMarkers = useFieldMarkers();
  const marker =
    fieldMarkers && markerOrdinal !== undefined
      ? findMarker(fieldMarkers.markers, "needed", markerOrdinal)
      : null;
  const className = CITATION_NEEDED_CLASS_NAME;

  if (fieldMarkers && marker) {
    return (
      <button
        type="button"
        data-citation-control
        aria-label="Add a citation here"
        className={className}
        onClick={() => fieldMarkers.citeAtMarker(marker)}
      >
        {t("citation needed")}
      </button>
    );
  }

  return <span className={className}>{t("citation needed")}</span>;
}
