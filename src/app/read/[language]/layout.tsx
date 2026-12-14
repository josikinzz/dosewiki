import type { ReactNode } from "react";
import { UiLocaleProvider } from "@/i18n/client";
import { LocaleRouteMessages } from "@/i18n/LocaleRouteMessages";
import { resolveLocaleIdentity } from "@/i18n/localeRegistry.mjs";
import type { ClientMessageLocale } from "@/i18n/routeMessagePacks";
import { readerParams, type ReaderProps } from "./reader";

export const metadata = { robots: { index: false, follow: true } };

export default async function ReaderLayout({ params, children }: ReaderProps & { children: ReactNode }) {
  const { locale } = await readerParams(params);
  return (
    <UiLocaleProvider locale={locale.code}>
      <LocaleRouteMessages locale={locale.code as ClientMessageLocale}>
        <div lang={locale.htmlLang} dir={resolveLocaleIdentity(locale.code).direction}>
          {children}
        </div>
      </LocaleRouteMessages>
    </UiLocaleProvider>
  );
}
