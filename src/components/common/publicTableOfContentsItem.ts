import type { IconName } from "./Icon";

/** Kept apart from the component so server code can name the type without the DOM. */
export interface PublicTableOfContentsItem {
  id: string;
  label: string;
  icon?: IconName;
  tone?: "default" | "accent" | "warning";
}
