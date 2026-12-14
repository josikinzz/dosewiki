"use client";

import { LOCALE_REGISTRY } from "@/i18n/localeRegistry.mjs";
import { MirrorMessagesProvider } from "@/i18n/MirrorMessagesProvider";
import { usePathname } from "next/navigation";
import { SITE_FLAVOR } from "@/config/siteFlavor";
import { UiLocaleProvider, useUiLocale } from "@/i18n/client";
import { htmlLanguage, localeForPathname } from "@/i18n/messages";
import { getInitialAppearance } from "@/theme";
import { RouteErrorPage } from "./RouteErrorPage";

const initialAppearance = getInitialAppearance();

export function GlobalErrorDocument({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const hostLocale = useUiLocale();
  const pathLocale = localeForPathname(usePathname());
  const locale = hostLocale !== "en" ? hostLocale : pathLocale;
  const page = <RouteErrorPage error={error} reset={reset} boundary="global" />;

  return (
    <html
      lang={htmlLanguage(locale)}
      dir={LOCALE_REGISTRY[locale].direction}
      data-site={SITE_FLAVOR}
      data-theme={initialAppearance.colorScheme}
      data-visual-style={initialAppearance.visualStyle}
    >
      <body className="app-container theme-page-shell relative">
        <UiLocaleProvider locale={locale}>
          <MirrorMessagesProvider locale={locale}>{page}</MirrorMessagesProvider>
        </UiLocaleProvider>
      </body>
    </html>
  );
}
