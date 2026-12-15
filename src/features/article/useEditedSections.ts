import { useLayoutEffect, type RefObject } from "react";
import type { ArticleEditorSection } from "./articleSections";
import frame from "./InlineField.module.css";

export const sections: Record<string, ArticleEditorSection[]> = {
  introduction: ["summary", "identification", "classification"],
  "dosage-duration": ["dosage"],
  "subjective-effects": ["subjective_effects", "comparisons"],
  "reagent-testing": ["reagent_testing"],
  pharmacology: ["pharmacology"],
  interactions: ["interactions"],
  tolerance: ["tolerance"],
  "harm-potential": ["harm_potential"],
  "history-culture": ["history_culture"],
  legality: ["legality"],
  sources: ["references"],
};

export function useEditedSections(anchor: RefObject<HTMLElement | null>, changedSections: ReadonlySet<ArticleEditorSection>) {
  const marked = Object.keys(sections).filter((id) => sections[id].some((section) => changedSections.has(section))).join(" ");
  useLayoutEffect(() => {
    const scope = anchor.current?.closest(".theme-article-editor-scope");
    if (!scope || !marked) return;
    const links = scope.querySelectorAll(marked.split(" ").map((id) => 'nav a[href="#' + id + '"]').join(","));
    links.forEach((link) => link.classList.add(frame.changedSection));
    return () => links.forEach((link) => link.classList.remove(frame.changedSection));
  }, [marked, anchor]);
}
