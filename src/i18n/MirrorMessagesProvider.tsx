"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { UiLocale } from "./messages";

const providers = {
  "zh-Hans": dynamic<{ children: ReactNode }>(() => import("@/i18n/ChineseMessagesProvider")),
  "ru": dynamic<{ children: ReactNode }>(() => import("@/i18n/RussianMessagesProvider")),
  "fa": dynamic<{ children: ReactNode }>(() => import("@/i18n/PersianMessagesProvider")),
  "ar": dynamic<{ children: ReactNode }>(() => import("@/i18n/ArabicMessagesProvider")),
  "cs": dynamic<{ children: ReactNode }>(() => import("@/i18n/CzechMessagesProvider")),
  "de": dynamic<{ children: ReactNode }>(() => import("@/i18n/GermanMessagesProvider")),
  "es": dynamic<{ children: ReactNode }>(() => import("@/i18n/SpanishMessagesProvider")),
  "fr": dynamic<{ children: ReactNode }>(() => import("@/i18n/FrenchMessagesProvider")),
  "hi": dynamic<{ children: ReactNode }>(() => import("@/i18n/HindiMessagesProvider")),
  "ja": dynamic<{ children: ReactNode }>(() => import("@/i18n/JapaneseMessagesProvider")),
  "ko": dynamic<{ children: ReactNode }>(() => import("@/i18n/KoreanMessagesProvider")),
  "nl": dynamic<{ children: ReactNode }>(() => import("@/i18n/DutchMessagesProvider")),
  "pl": dynamic<{ children: ReactNode }>(() => import("@/i18n/PolishMessagesProvider")),
  "pt": dynamic<{ children: ReactNode }>(() => import("@/i18n/PortugueseMessagesProvider")),
};

export function MirrorMessagesProvider({ locale, children }: { locale: UiLocale; children: ReactNode }) {
  if (locale === "en") return children;
  const Provider = providers[locale];
  return <Provider>{children}</Provider>;
}
