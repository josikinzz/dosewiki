import {
  STUB_THRESHOLD,
  type ArticleStubReason,
} from "@/schema/substance/articleStubPolicy";
import type { CoverageGlyphKey } from "./coverageGlyphs";
import type {
  CoverageBibliographyState,
  CoverageCitationStatus,
  CoverageContentStatus,
} from "./coverageModel";

export type CoverageTone = "success" | "warning" | "quiet" | "blank";

export interface CoverageStatusDisplay {
  label: string;
  description: string;
  tone: CoverageTone;
  glyph?: CoverageGlyphKey;
  mark?: string;
}

export const COVERAGE_CONTENT_DISPLAY: Record<
  CoverageContentStatus,
  CoverageStatusDisplay
> = {
  filled: {
    label: "Written",
    description: "The section has published text or data.",
    tone: "quiet",
    mark: "•",
  },
  empty: {
    label: "Empty",
    description: "The section has no published text.",
    tone: "warning",
    glyph: "emptySlot",
  },
};

export const COVERAGE_CITATION_DISPLAY: Record<
  CoverageCitationStatus,
  CoverageStatusDisplay
> = {
  cited: {
    label: "Cited",
    description: "The section has at least one citation.",
    tone: "success",
    glyph: "quotes",
  },
  bare: {
    label: "No citations",
    description:
      "The article has a reference list, but this section cites nothing.",
    tone: "warning",
    glyph: "warningCircle",
  },
  unattempted: {
    label: "Not cited yet",
    description:
      "The article has no reference list yet.",
    tone: "quiet",
    mark: "–",
  },
  "not-applicable": {
    label: "No content",
    description: "The section is empty, so there is nothing to cite.",
    tone: "blank",
  },
};

export const COVERAGE_STUB_DISPLAY: Record<
  "stub" | "complete",
  CoverageStatusDisplay
> = {
  stub: {
    label: "Stub",
    description: `${STUB_THRESHOLD} or more sections are empty, or there is no dosage or duration data.`,
    tone: "warning",
    glyph: "warningCircle",
  },
  complete: {
    label: "Not a stub",
    description: "Enough sections are written.",
    tone: "blank",
  },
};

export const COVERAGE_REVIEW_DISPLAY: Record<
  "reviewed" | "unreviewed",
  CoverageStatusDisplay
> = {
  reviewed: {
    label: "Reviewed",
    description:
      "An editor has finished a manual review.",
    tone: "success",
    glyph: "sealCheck",
  },
  unreviewed: {
    label: "Not reviewed",
    description: "No finished review yet.",
    tone: "quiet",
    mark: "–",
  },
};

export const COVERAGE_STUB_REASON_LABEL: Record<ArticleStubReason, string> = {
  "missing-sections": `${STUB_THRESHOLD} or more sections empty`,
  "no-dosage": "no dosage or duration data",
};

export const COVERAGE_BIBLIOGRAPHY_DISPLAY: Record<
  CoverageBibliographyState,
  { label: string; description: string }
> = {
  structured: {
    label: "References",
    description: "The article has a reference list.",
  },
  legacy: {
    label: "Older list",
    description:
      "The article has an older source list that is not linked to its text.",
  },
  none: {
    label: "No sources",
    description: "The article lists no sources.",
  },
};

export const COVERAGE_TONE_CLASS: Record<CoverageTone, string> = {
  success: "text-dose-success",
  warning: "text-dose-warning",
  quiet: "text-dose-text-ghost",
  blank: "text-dose-text-ghost",
};
