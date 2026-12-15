"use client";

import { Icon } from "@/components/common/Icon";
import { SmartLink } from "@/components/common/SmartLink";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useT, useUiLocale } from "@/i18n/client";
import { LOCALE_REGISTRY, resolveLocaleIdentity, type LocaleCode } from "@/i18n/localeRegistry.mjs";
import type { LanguageDestination } from "./languageGlossary";
import styles from "./HomeLanguageMenu.module.css";

const englishOrigin = `https://${LOCALE_REGISTRY.en.publicHost}`;
const languageLabels: Record<LocaleCode, string> = {
  en: "Languages",
  ar: "اختر اللغة",
  cs: "Vybrat jazyk",
  de: "Sprache wählen",
  es: "Elegir idioma",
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

type LanguageChoice = Pick<LanguageDestination, "code" | "nativeName" | "name" | "direction">;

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

function siteHref(code: string) {
  const { publicHost, pathPrefix } = resolveLocaleIdentity(code);
  return publicHost ? `https://${publicHost}/` : `${englishOrigin}${pathPrefix}`;
}

function languageGlossaryHref(code: string) {
  return `${siteHref(code).replace(/\/$/, "")}/glossary`;
}

export function HomeLanguageMenu({
  languages,
  websites,
}: {
  languages: readonly LanguageChoice[];
  websites?: Readonly<Record<string, string>>;
}) {
  const locale = useUiLocale();
  const t = useT();
  const names = new Intl.DisplayNames(locale, { type: "language", fallback: "none" });
  const choices = orderHomeLanguages(languages);
  const current = choices.find((language) => language.code === locale) ?? choices[0];
  const label = languageLabels[locale];
  const glossary = t("Glossary");

  return (
    <div className={styles.corner} lang={locale} dir={current.direction}>
      <DropdownMenu dir={current.direction}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="quiet"
            size="auto"
            className={styles.trigger}
            aria-label={`${label} · ${current.nativeName}`}
            title={`${label} · ${current.nativeName}`}
          >
            <Icon icon="lucide:languages" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          align="start"
          sideOffset={10}
          collisionPadding={12}
          className={styles.menu}
          lang={locale}
          aria-label={label}
        >
          {choices.map((language) => {
            const active = language.code === locale;
            const localName = names.of(language.code) ?? language.name;
            return (
              <DropdownMenuItem asChild key={language.code} textValue={localName}>
                <SmartLink
                  className={styles.item}
                  href={websites?.[language.code] ?? siteHref(language.code)}
                  hrefLang={language.code}
                  aria-current={active ? "page" : undefined}
                >
                  <bdi lang={language.code} dir={language.direction} className="font-medium">
                    {language.nativeName}
                  </bdi>
                  {active ? (
                    <Icon icon="lucide:check" className="theme-icon-accent" />
                  ) : (
                    <span className="theme-text-muted text-end text-xs">{localName}</span>
                  )}
                </SmartLink>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      {locale !== "en" && (
        <Button asChild variant="quiet" size="auto" className={styles.glossary}>
          <SmartLink href={languageGlossaryHref(locale)} hrefLang={locale} aria-label={glossary} title={glossary}>
            <Icon icon="lucide:book-open" />
            <span className="max-sm:hidden">{glossary}</span>
          </SmartLink>
        </Button>
      )}
    </div>
  );
}
