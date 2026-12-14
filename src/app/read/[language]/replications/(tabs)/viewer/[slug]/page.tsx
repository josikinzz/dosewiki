import { notFound } from "next/navigation";

import { parseReplicationViewerSlug } from "@/features/replications/galleryUrlState";
import {
  getReplicationsGalleryMetadata,
  ReplicationsGalleryRoute,
} from "@/app/replications/(tabs)/_components/ReplicationsGalleryRoute";
import { readerParams, type ReaderProps } from "../../../../reader";

type LocalizedViewerPageProps = ReaderProps<{ slug: string }>;

export async function generateMetadata({ params }: LocalizedViewerPageProps) {
  const { slug } = await readerParams(params);
  return getReplicationsGalleryMetadata(parseReplicationViewerSlug(new URLSearchParams({ viewer: slug })));
}

export default async function LocalizedReplicationViewerPage({ params }: LocalizedViewerPageProps) {
  const { slug, locale } = await readerParams(params);
  const viewerSlug = parseReplicationViewerSlug(new URLSearchParams({ viewer: slug }));
  if (!viewerSlug) notFound();
  return <ReplicationsGalleryRoute viewerSlug={viewerSlug} locale={locale} />;
}
