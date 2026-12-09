export type CitationLink = {
  accessibleLabel: string;
  href: string;
  label: string;
  markerOrdinal?: number;
  referenceId?: string;
  title?: string;
};

export const CITATION_SUP_CLASS_NAME =
  "relative -top-[0.42em] ml-0.5 inline-flex gap-[0.32em] align-baseline text-[0.62em] leading-none";

export const CITATION_LINK_CLASS_NAME =
  "theme-citation-marker theme-navigation-target inline-flex scroll-mt-20 items-center rounded-[0.12rem] px-[0.22em] py-[0.02em] font-medium leading-[1.05] tabular-nums no-underline";

export const CITATION_NEEDED_CLASS_NAME =
  "theme-citation-needed-marker relative -top-[0.42em] ml-0.5 inline-block whitespace-nowrap align-baseline text-[0.62em] italic leading-none";
