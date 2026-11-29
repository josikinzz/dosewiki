import type { TranslationLocale } from "./locales.mjs";

export type PromptStyleExample = {
  id: string;
  source?: string;
  before: string;
  after: string;
  why: string;
  addedAt?: number;
};

export type PromptStyleGuide = {
  rules: readonly string[];
  examples: readonly PromptStyleExample[];
  revision: string;
};

export const STYLE_EXAMPLE_LIMIT: number;
export const STYLE_EXAMPLE_CHAR_CAP: number;

export function styleExampleTerms(english: string | undefined): string[];
export function styleExampleOverlap(example: PromptStyleExample, text: string): number;
export function selectStyleExamples<T extends PromptStyleExample>(examples: readonly T[], text: string, options?: { limit?: number; charCap?: number }): T[];
export type StyleGuidePromptStrings = {
  styleRulesHeading: (label: string) => string;
  styleExamplesHeading: string;
  styleExampleSource: (text: string) => string;
  styleExampleBefore: (text: string) => string;
  styleExampleAfter: (text: string) => string;
  styleExampleWhy: (text: string) => string;
};
export const STYLE_GUIDE_PROMPT_STRINGS: Readonly<StyleGuidePromptStrings>;
export function styleGuidePromptLines(locale: TranslationLocale, styleGuide: PromptStyleGuide | null | undefined, text: string, say?: StyleGuidePromptStrings): string[];
