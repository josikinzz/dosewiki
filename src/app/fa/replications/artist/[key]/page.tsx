import type { Metadata } from "next";

import {
  getReplicationArtistMetadata,
  ReplicationArtistRoute,
} from "@/app/replications/artist/[key]/_components/ReplicationArtistRoute";
import { UiLocaleProvider } from "@/i18n/client"
import { setRequestLocale } from "@/i18n/server";
import { LIVE_LOCALES } from "@server/next/localeHostPolicy";
import { renderEditorOnRequest, routeStaticParams, EDITOR_DYNAMIC_PROBE } from "@server/next/staticParams";

export const revalidate = 21600;
export const dynamicParams = true;

export function generateStaticParams() {
  return routeStaticParams({ key: EDITOR_DYNAMIC_PROBE }, () => []);
}

const LOCALE = LIVE_LOCALES["fa.dose.wiki"];

type LocalizedArtistPageProps = {
  params: Promise<{ key: string }>;
  searchParams?: Promise<{ viewer?: string }>;
};

export async function generateMetadata({ params, searchParams }: LocalizedArtistPageProps): Promise<Metadata> {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { key } = await params;
  return getReplicationArtistMetadata(key, LOCALE, (await searchParams)?.viewer);
}

export default async function LocalizedReplicationArtistPage({ params }: LocalizedArtistPageProps) {
  await renderEditorOnRequest();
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
