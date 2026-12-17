import type { ComponentPropsWithoutRef } from "react";
import { t } from "@/i18n/server";
import { cn } from "@/lib/utils";
import {
  CITATION_LINK_CLASS_NAME,
  CITATION_NEEDED_CLASS_NAME,
  CITATION_SUP_CLASS_NAME,
  type CitationLink,
} from "./CitationMarks.shared";

type CitationSupProps = Omit<ComponentPropsWithoutRef<"sup">, "children"> & {
  citations: CitationLink[];
  linkClassName?: string;
};

export function CitationSup({
  className,
  citations,
  linkClassName,
  ...props
}: CitationSupProps) {
  const citationClassName = cn(CITATION_LINK_CLASS_NAME, linkClassName);
  return (
    <sup className={cn(CITATION_SUP_CLASS_NAME, className)} {...props}>
      {citations.map((citation, index) => (
        <a
          key={`${citation.href}-${citation.label}-${index}`}
          href={citation.href}
          data-reference-id={citation.referenceId}
          aria-label={t(citation.accessibleLabel, { number: citation.label })}
          title={citation.title}
          className={citationClassName}
        >
          {citation.label}
        </a>
      ))}
    </sup>
  );
}

export function CitationNeededMarker() {
  return <span className={CITATION_NEEDED_CLASS_NAME}>{t("citation needed")}</span>;
}

export default CitationSup;
