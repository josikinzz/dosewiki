import type { GlossaryUses } from "./glossary-use.mjs";
import type { PromptStyleGuide } from "./style-guide.mjs";

export type TranslationLocale = {
  code: string;
  label: string;
  scriptGate: "simplified" | "none";
  script?: "Latn" | "Hans" | "Cyrl" | "Arab" | "Deva" | "Jpan" | "Kore";
  lengthBand: [number, number];
  systemPrompt: string;
  instructions?: Partial<PromptInstructions>;
};

export type PromptInstructions = {
  translateInto: (label: string) => string;
  inputHeading: string;
  returnOnly: string;
  labelContextHeading: string;
  pageContextHeading: string;
  pageKind: (kind: string) => string;
  pageContextLine: (kind: string, title: string, section: string, ids: readonly string[]) => string;
  pageSectionLine: (section: string, ids: readonly string[]) => string;
  safetyNote: string;
  markupNote: string;
  placeholderNote: string;
  protectedTokenNote: string;
  dateTokenNote: string;
  styleRulesHeading: (label: string) => string;
  styleExamplesHeading: string;
  styleExampleSource: (text: string) => string;
  styleExampleBefore: (text: string) => string;
  styleExampleAfter: (text: string) => string;
  styleExampleWhy: (text: string) => string;
  glossaryHeading: string;
  withAlternatives: (expected: string, alternatives: readonly string[]) => string;
  alternativesNote: string;
  usageNotesHeading: (label: string) => string;
  retryNote: (note: string) => string;
};

export const PROMPT_INSTRUCTIONS: Readonly<PromptInstructions>;

export function promptInstructions(locale: Pick<TranslationLocale, "instructions"> | null | undefined): PromptInstructions;

export const LOCALES: Readonly<Record<string, TranslationLocale>>;

export function resolveLocale(code: string): TranslationLocale;

export function isLatinName(word: string, source: string): boolean;

export function glossaryPath(code: string): string;


export type PromptContextKind = "article" | "effect" | "report" | "library" | "replication" | "profile" | "any";

export const GLOSS_CAP: number;

export const PAGE_CONTEXT_CAP: number;

export function quotePageContext(value: unknown): string;

export function kindInContext(kind: string, contexts: ReadonlySet<string>): boolean;

export function buildBatchPrompt(
  locale: TranslationLocale,
  units: readonly { id: string; source: string; contextClass: string; markup?: boolean; contextKind?: PromptContextKind; context?: string; page?: { kind: PromptContextKind; title: string; section?: string; metadata?: Record<string, string> } }[],
  options?: {
    retryNote?: string;
    glossary?: Readonly<Record<string, string>>;
    glosses?: Readonly<Record<string, string>>;
    kinds?: Readonly<Record<string, string>>;
    uses?: GlossaryUses;
    styleGuide?: PromptStyleGuide | null;
  },
): string;
