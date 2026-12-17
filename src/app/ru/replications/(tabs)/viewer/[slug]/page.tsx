import { notFound } from "next/navigation";

import { parseReplicationViewerSlug } from "@/features/replications/galleryUrlState";
import {
  getReplicationsGalleryMetadata,
  ReplicationsGalleryRoute,
} from "@/app/replications/(tabs)/_components/ReplicationsGalleryRoute";
import { setRequestLocale } from "@/i18n/server";
import { LIVE_LOCALES } from "@server/next/localeHostPolicy";
import { renderEditorOnRequest, routeStaticParams, EDITOR_DYNAMIC_PROBE } from "@server/next/staticParams";

export const revalidate = 21600;
export const dynamicParams = true;

export function generateStaticParams() {
  return routeStaticParams({ slug: EDITOR_DYNAMIC_PROBE }, () => []);
}

const LOCALE = LIVE_LOCALES["ru.dose.wiki"];

type LocalizedViewerPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: LocalizedViewerPageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { slug } = await params;
  return getReplicationsGalleryMetadata(
    parseReplicationViewerSlug(new URLSearchParams({ viewer: slug })),
  );
}

export default async function LocalizedReplicationViewerPage({ params }: LocalizedViewerPageProps) {
  await renderEditorOnRequest();
  setRequestLocale(LOCALE.code);
  const { slug } = await params;
  const viewerSlug = parseReplicationViewerSlug(new URLSearchParams({ viewer: slug }));
  if (!viewerSlug) notFound();
  return <ReplicationsGalleryRoute viewerSlug={viewerSlug} locale={LOCALE} />;
}
