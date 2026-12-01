const marks = new Map<string, number>();
let sequence = 0;

export function markInboxStale(locales: Iterable<string>): void {
  for (const locale of locales) marks.set(locale, ++sequence);
}

export function inboxStaleMark(locale: string): number | undefined {
  return marks.get(locale);
}

export function clearInboxStaleMark(locale: string, mark: number | undefined): void {
  if (mark !== undefined && marks.get(locale) === mark) marks.delete(locale);
}
