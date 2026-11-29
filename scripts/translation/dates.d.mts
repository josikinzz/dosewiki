export type SourceDate = { y?: number; m?: number; d?: number };
export type ProtectableDate = { start: number; end: number; text: string; date: SourceDate & { m: number } };
export function sourceDates(source: string): SourceDate[][];
export function protectableDates(text: string, locale: string | { code: string } | null | undefined): ProtectableDate[];
export function renderDate(date: SourceDate & { m: number }, locale: string | { code: string }, options?: { spaced?: boolean; yearWord?: boolean }): string;
export function dateLocaleOf(locale: string | { code: string } | null | undefined): "zh-Hans" | "ru" | null;
export function checkDates(input: { source: string; target: string; locale: string | { code: string } }): { impossible: string[]; mismatched: string[] };
export function repairDates(input: { source: string; target: string; locale: string | { code: string } }): {
  target: string;
  repaired: Array<{ from: string; to: string }>;
};
