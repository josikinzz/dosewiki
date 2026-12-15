"use client";

import type { ComponentProps } from "react";
import { useUiLocale } from "@/i18n/client";
import { localeDirection } from "@/i18n/localeDirection";
import { htmlLanguage } from "@/i18n/messages";

export function LocaleHtml(props: Omit<ComponentProps<"html">, "lang">) {
  const locale = useUiLocale();
  return <html {...props} lang={htmlLanguage(locale)} dir={localeDirection(locale)} />;
}
