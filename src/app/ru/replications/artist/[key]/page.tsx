import type { Metadata } from "next";

import {
  getReplicationArtistMetadata,
  ReplicationArtistRoute,
} from "@/app/replications/artist/[key]/_components/ReplicationArtistRoute";
import { UiLocaleProvider } from "@/i18n/client"
import { setRequestLocale } from "@/i18n/server";
import { LIVE_LOCALES } from "@server/next/localeHostPolicy";

export const revalidate = 21600;
export const dynamicParams = true;

export function generateStaticParams() {
  return [];
}

const LOCALE = LIVE_LOCALES["ru.dose.wiki"];

type LocalizedArtistPageProps = {
  params: Promise<{ key: string }>;
};

export async function generateMetadata({ params }: LocalizedArtistPageProps): Promise<Metadata> {
  setRequestLocale(LOCALE.code);
  const { key } = await params;
  return getReplicationArtistMetadata(key, LOCALE);
}

export default async function LocalizedReplicationArtistPage({ params }: LocalizedArtistPageProps) {
  setRequestLocale(LOCALE.code);
  const { key } = await params;
  return (
    <UiLocaleProvider locale={LOCALE.code}>
      <div lang={LOCALE.htmlLang}>
        <ReplicationArtistRoute artistKey={key} locale={LOCALE} />
      </div>
    </UiLocaleProvider>
  );
}
