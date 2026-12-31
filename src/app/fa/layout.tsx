import type { ReactNode } from "react";
import { MIRROR_PAGE_DEFAULT_METADATA } from "@server/next/translatedPageIndexing";
import { LocaleRouteMessages } from "@/i18n/LocaleRouteMessages";

export const metadata = MIRROR_PAGE_DEFAULT_METADATA;

export default function MirrorLayout({ children }: { children: ReactNode }) {
  return (
    <LocaleRouteMessages locale="fa">
      <div lang="fa" dir="rtl">{children}</div>
    </LocaleRouteMessages>
  );
}
