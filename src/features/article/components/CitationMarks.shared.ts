import "@/styles/article-citations.css";
export type CitationLink = {
  accessibleLabel: string;
  href: string;
  label: string;
  markerOrdinal?: number;
  referenceId?: string;
  title?: string;
};

export const CITATION_SUP_CLASS_NAME =
  "theme-inline-citations relative -top-[0.48em] ml-[0.12em] align-baseline leading-none";

export const CITATION_LINK_CLASS_NAME =
  "theme-citation-marker theme-navigation-target relative inline-flex scroll-mt-20 items-center whitespace-nowrap font-normal tabular-nums no-underline";

export const CITATION_NEEDED_CLASS_NAME =
  "theme-citation-needed-marker relative -top-[0.42em] ml-0.5 inline-block whitespace-nowrap align-baseline italic leading-none";
