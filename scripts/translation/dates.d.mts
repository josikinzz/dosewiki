export type SourceDate = { y?: number; m?: number; d?: number };
export function sourceDates(source: string): SourceDate[][];
export function dateLocaleOf(locale: string | { code: string } | null | undefined): "zh-Hans" | "ru" | null;
export function checkDates(input: { source: string; target: string; locale: string | { code: string } }): { impossible: string[]; mismatched: string[] };
export function repairDates(input: { source: string; target: string; locale: string | { code: string } }): {
  target: string;
  repaired: Array<{ from: string; to: string }>;
};
