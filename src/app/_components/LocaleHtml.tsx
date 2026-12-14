"use client";

import type { ComponentProps } from "react";
import { useUiLocale } from "@/i18n/client";
import { LOCALE_REGISTRY } from "@/i18n/localeRegistry.mjs";
import { htmlLanguage } from "@/i18n/messages";

export function LocaleHtml(props: Omit<ComponentProps<"html">, "lang">) {
  const locale = useUiLocale();
  return <html {...props} lang={htmlLanguage(locale)} dir={LOCALE_REGISTRY[locale].direction} />;
}
