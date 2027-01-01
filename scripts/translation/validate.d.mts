import type { GlossaryUses } from "./glossary-use.mjs";
import type { TranslationLocale } from "./locales.mjs";

export const DEFECT_CODES: Readonly<Record<string, string>>;
export const BLOCKING_DEFECTS: readonly string[];
export function isBlocking(defects: readonly string[]): boolean;
export function findTraditionalCharacter(text: string, source?: string): string | null;
export function hasChinese(text: string): boolean;
export function extractNumbers(text: string): string[];
export function compareNumbers(source: string, target: string): { dropped: string[]; added: string[]; sourceNumbers: string[] };
export function validateSegment(input: {
  source: string;
  target: unknown;
  locale: TranslationLocale;
  glossary?: Readonly<Record<string, string>>;
  glossaryUses?: GlossaryUses;
  glossaryKinds?: Readonly<Record<string, string>>;
  contextKind?: string;
  markup?: boolean;
  html?: boolean;
  exactTarget?: string;
  latinNames?: Iterable<string>;
}): { defects: string[]; details: Record<string, unknown> };
export function compareHtmlMarkup(source: string, target: string): { ok: boolean; source: string[]; target: string[]; unsafe: string[] };
export function findNumberOrderSwaps(source: string, target: string): Array<{ unit: string; source: string[]; target: string[] }>;
export function findRepeatedPunctuation(source: string, target: string): string[];
export function findLeftoverLatin(input: {
  source: string;
  target: string;
  glossary?: Readonly<Record<string, string>>;
  glossaryUses?: GlossaryUses;
  latinNames?: Iterable<string>;
  markup?: boolean;
}): string[];
export function parseModelJson(raw: unknown): { ok: boolean; code: string | null; value: Record<string, unknown> | null };
export function proseWords(text: string): string[];
export function looksUntranslated(source: string, target: string, locale: TranslationLocale): boolean;
