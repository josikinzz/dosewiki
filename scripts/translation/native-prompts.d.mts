import type { PromptInstructions, TranslationLocale } from "./locales.mjs";

export type NativePrompt = {
  systemPrompt: string;
  instructions: Partial<PromptInstructions>;
};

export const NATIVE_PROMPTS: Readonly<Record<string, NativePrompt>>;

export function nativeLocale(code: string): TranslationLocale | null;
