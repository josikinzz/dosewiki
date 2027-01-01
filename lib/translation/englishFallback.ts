import { cache } from "react";

import { localeDirection } from "../../src/i18n/localeDirection";

// Localized pages render English wherever a leaf has no translation yet.
// WCAG 3.1.2 asks for that English to carry lang="en". The localizer notes
// the untranslated English leaves of every record it localizes in a
// per-request store; prose renderers look their text up there. The store
// lives only on the server for one render, so it adds nothing to the RSC
// payload or to cached records. In a client bundle React's `cache` does not
// memoize, so the store is always empty there and no element changes.

export type FallbackPointer = readonly (string | number)[];

export type EnglishFallbackAttributes = { lang: "en"; dir?: "ltr" };

export type EnglishFallbackStore = { locale: string | null; sources: Set<string> };

export type LocalizedSegmentCoverage = { translated: number; untranslated: number; total: number };

/** Segment counts for one localization: how much of it rendered translated. */
export function localizedSegmentCoverage({ applied, missing }: { applied: number; missing: number }): LocalizedSegmentCoverage {
  return { translated: applied, untranslated: missing, total: applied + missing };
}

export function valueAtPointer(root: unknown, pointer: FallbackPointer): unknown {
  let node = root;
  for (const part of pointer) {
    if (node === null || typeof node !== "object") return undefined;
    node = (node as Record<string | number, unknown>)[part];
  }
  return node;
}

/**
 * Pointers of the plain leaves in an `assembleLocaleDataset` fallback list.
 * A markup span is part of a larger field, so its pointer names the whole
 * field and cannot be marked as one English string.
 */
export function englishFallbackPointers(fallback: readonly { pointer: FallbackPointer; markup?: true }[]): FallbackPointer[] {
  return fallback.filter((segment) => !segment.markup).map((segment) => segment.pointer);
}

/** The English strings found at `pointers` in the English source record. */
export function fallbackSources(record: unknown, pointers: readonly FallbackPointer[] | undefined): string[] {
  const sources = new Set<string>();
  for (const pointer of pointers ?? []) {
    const value = valueAtPointer(record, pointer);
    if (typeof value === "string" && value.trim()) sources.add(value);
  }
  return [...sources];
}

export function recordEnglishFallback(store: EnglishFallbackStore, locale: string, sources: Iterable<string>): void {
  if (locale === "en") return;
  store.locale = locale;
  for (const source of sources) store.sources.add(source);
}

export function englishFallbackAttributesIn(
  store: EnglishFallbackStore,
  text: string | null | undefined,
): EnglishFallbackAttributes | null {
  if (!store.locale || store.locale === "en" || typeof text !== "string" || !store.sources.has(text)) return null;
  return localeDirection(store.locale) === "rtl" ? { lang: "en", dir: "ltr" } : { lang: "en" };
}

const requestStore = cache((): EnglishFallbackStore => ({ locale: null, sources: new Set() }));

export function noteEnglishFallback(locale: string, sources: Iterable<string>): void {
  recordEnglishFallback(requestStore(), locale, sources);
}

/** `lang`/`dir` for prose that rendered untranslated English on a localized page. */
export function englishFallbackAttributes(text: string | null | undefined): EnglishFallbackAttributes | null {
  return englishFallbackAttributesIn(requestStore(), text);
}

/** The locale this request's records were localized to. Null on English pages and in client bundles. */
export function localizedProseLocale(): string | null {
  return requestStore().locale;
}
