export type SourceDate = { y?: number; m?: number; d?: number };
export type ProtectableDate = { start: number; end: number; text: string; date: SourceDate & { m: number }; english: boolean; precedingWord: string | null };
export type DateCheck = { impossible: string[]; mismatched: string[]; stray: string[]; miscounted: string[] };
export function dateDefectCount(found: DateCheck): number;
export function precedingLatinWord(text: string): string | null;
export function absorbStrayUnits(input: { before: string; after: string; date: SourceDate & { m: number }; locale: string | { code: string } }): { before: string; after: string; yearWord: boolean };
export function sourceDates(source: string): SourceDate[][];
export function protectableDates(text: string, locale: string | { code: string } | null | undefined): ProtectableDate[];
export function renderDate(date: SourceDate & { m: number }, locale: string | { code: string }, options?: { spaced?: boolean; yearWord?: boolean }): string;
export function dateLocaleOf(locale: string | { code: string } | null | undefined): "zh-Hans" | "ru" | null;
export function checkDates(input: { source: string; target: string; locale: string | { code: string } }): DateCheck;
export function repairDates(input: { source: string; target: string; locale: string | { code: string } }): {
  target: string;
  repaired: Array<{ from: string; to: string }>;
};
