import type { TranslationLocale } from "./locales.mjs";

export type CatalogDamage = { code: string; detail: string };
export const CATALOG_DAMAGE: Readonly<Record<string, string>>;
export function sourceDates(source: string): Array<{ text: string; day?: number; month: number; year?: string }>;
export function icuArguments(text: string): string[];
export function catalogOutputDamage(input: {
  source: string;
  target: string;
  locale: Pick<TranslationLocale, "code" | "scriptGate"> | null | undefined;
  glossary?: Record<string, string>;
  glossaryUses?: Record<string, unknown>;
  latinNames?: readonly string[];
}): CatalogDamage[];
export function describeDamage(damage: readonly CatalogDamage[]): string;
