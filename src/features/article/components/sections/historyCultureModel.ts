import type { ReactNode } from "react";

export interface HistorySubsectionViewModel {
  content: ReactNode;
  heading: string;
  id: string;
}

interface HistoryText {
  fullContent: ReactNode;
  excerpt?: { preview: ReactNode; continuation: ReactNode };
}

export interface HistorySectionViewModel extends HistoryText {
  hasContent: boolean;
  heading: string;
  icon: string;
  id: string;
  isNotableIndividuals: boolean;
  subsections: HistorySubsectionViewModel[];
}

export interface HistoryCultureViewModel {
  freeform?: HistoryText;
  overview?: ReactNode;
  sections: HistorySectionViewModel[];
}
