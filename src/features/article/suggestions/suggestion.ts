import { ARTICLE_FEEDBACK_DETAILS_MAX_LENGTH } from "../feedback/articleFeedback";
import { ARTICLE_SECTION_LABELS, type ArticleEditorSection } from "../articleSections";
import type { UiLocale } from "@/i18n/messages";

export interface SuggestionField {
  path: string;
  section: ArticleEditorSection;
  label: string;
  text: string;
  referenceId?: string;
  range?: { min: number | null; max: number | null; unit: string };
}

export interface SuggestionSource {
  slug: string;
  locale: UiLocale;
  title: string;
  revision: string;
  fields: SuggestionField[];
}

export interface SuggestedChange extends SuggestionField {
  next: string;
}

export function changedFields(fields: SuggestionField[], drafts: ReadonlyMap<string, string>): SuggestedChange[] {
  return fields.flatMap((field) => {
    const next = drafts.get(field.path)?.trim();
    return next === undefined || next === field.text.trim() ? [] : [{ ...field, next }];
  });
}

// Keep both sides of the changed passage and a little surrounding context.
// A typo in a long history section should still fit in a single feedback item.
export function changeExcerpt({ text, next }: SuggestedChange) {
  let start = 0;
  let end = 0;
  const length = Math.min(text.length, next.length);
  while (start < length && text[start] === next[start]) start++;
  while (end < length - start && text[text.length - 1 - end] === next[next.length - 1 - end]) end++;
  let left = Math.max(0, start - 65);
  let right = Math.max(0, end - 65);
  // A shared prefix or suffix can end halfway through an emoji.
  if (left && /[\uDC00-\uDFFF]/.test(text[left])) left--;
  if (right && /[\uDC00-\uDFFF]/.test(text[text.length - right])) right--;
  const clip = (value: string) =>
    (left ? "…" : "") + value.slice(left, value.length - right) + (right ? "…" : "");
  return { before: clip(text), after: clip(next) };
}

export function suggestionDetails(
  source: SuggestionSource,
  changes: SuggestedChange[],
  note: string,
) {
  const sections = [...new Set(changes.map(({ section }) => section))];
  const parts = [
    `Suggested edit · ${source.locale} · ${sections.map((key) => ARTICLE_SECTION_LABELS[key]).join(", ")}`,
    ...changes.map((change) => {
      const { before, after } = changeExcerpt(change);
      return [
        `${change.label} (${change.path})`,
        `Original: ${JSON.stringify(before)}`,
        `Suggested: ${JSON.stringify(after)}`,
      ].join("\n");
    }),
    ...(note.trim() ? [`Reader note: ${note.trim()}`] : []),
    `Source version: ${source.revision}`,
  ];
  const details = parts.join("\n\n");
  return { details, excess: details.length - ARTICLE_FEEDBACK_DETAILS_MAX_LENGTH };
}
