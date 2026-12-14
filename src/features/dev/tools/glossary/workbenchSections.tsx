import type { WorkbenchView, WordsList } from "@server/translation/reviewInboxTypes";

export type WorkbenchSection = WordsList | Exclude<WorkbenchView, "words">;

const SECTIONS: readonly { value: WorkbenchSection; label: string }[] = [
  { value: "terms", label: "Terms" },
  { value: "inbox", label: "Waiting" },
  { value: "suggestions", label: "Suggestions" },
  { value: "labels", label: "Interface text" },
  { value: "pages", label: "Articles" },
  { value: "style", label: "Style guide" },
];

export function workbenchTabs(waiting: Partial<Record<WorkbenchSection, number | "unavailable" | null>>, disabled: boolean) {
  return SECTIONS.map((option) => {
    const count = waiting[option.value];
    const noun = option.value === "inbox" || option.value === "suggestions" ? "waiting" : "to review";
    const description = count === null ? "count not loaded" : count === "unavailable" ? "count unavailable" : `${count} ${noun}`;
    const badge = typeof count === "number" ? count : count === "unavailable" ? "!" : "–";
    return {
      value: option.value,
      controls: `glossary-view-${option.value}`,
      disabled,
      label: count === undefined ? option.label : <>{option.label}<span className="sr-only">{`, ${description}`}</span></>,
      badge: count === undefined ? undefined : <span aria-hidden title={description} className="tabular-nums">{badge}</span>,
    };
  });
}
