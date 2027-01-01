import type { LocaleCode } from "@/i18n/localeRegistry.mjs";
import type { LanguageDestination } from "./languageGlossary";

export const languageLabels: Record<LocaleCode, string> = {
  en: "Languages",
  ar: "اختر اللغة",
  cs: "Vybrat jazyk",
  de: "Sprache wählen",
  es: "Elegir idioma",
  fa: "انتخاب زبان",
  fr: "Choisir la langue",
  hi: "भाषा चुनें",
  ja: "言語を選択",
  ko: "언어 선택",
  nl: "Taal kiezen",
  pl: "Wybierz język",
  pt: "Escolher idioma",
  ru: "Выбрать язык",
  "zh-Hans": "选择语言",
};

const SPEAKER_POPULATION_ORDER: readonly LocaleCode[] = [
  "en",
  "zh-Hans",
  "hi",
  "es",
  "ar",
  "fr",
  "pt",
  "ru",
  "fa",
  "de",
  "ja",
  "ko",
  "pl",
  "nl",
  "cs",
];

const speakerPopulationRank = new Map<string, number>(
  SPEAKER_POPULATION_ORDER.map((code, index) => [code, index]),
);

export type LanguageChoice = Pick<LanguageDestination, "code" | "nativeName" | "name" | "direction">;

export function orderHomeLanguages(languages: readonly LanguageChoice[]): LanguageChoice[] {
  return [
    { code: "en", nativeName: "English", name: "English", direction: "ltr" as const },
    ...languages.filter((language) => language.code !== "en"),
  ].sort((a, b) => {
    const rankA = speakerPopulationRank.get(a.code) ?? Number.MAX_SAFE_INTEGER;
    const rankB = speakerPopulationRank.get(b.code) ?? Number.MAX_SAFE_INTEGER;
    return rankA - rankB || a.name.localeCompare(b.name, "en");
  });
}

const ENGLISH_MENU_LABELS: Partial<Record<string, string>> = {
  "zh-Hans": "Chinese",
};

export function homeLanguageEnglishLabel(language: Pick<LanguageChoice, "code" | "name">): string | null {
  if (language.code === "en") return null;
  return ENGLISH_MENU_LABELS[language.code] ?? language.name;
}
