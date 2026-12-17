import { notFound } from "next/navigation";

import { parseReplicationViewerSlug } from "@/features/replications/galleryUrlState";
import {
  getReplicationsGalleryMetadata,
  ReplicationsGalleryRoute,
} from "../../_components/ReplicationsGalleryRoute";
import { renderEditorOnRequest, routeStaticParams, EDITOR_DYNAMIC_PROBE } from "@server/next/staticParams";

export const revalidate = 86400;
export const dynamicParams = true;

export function generateStaticParams() {
  return routeStaticParams({ slug: EDITOR_DYNAMIC_PROBE }, () => []);
}

type ReplicationViewerPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: ReplicationViewerPageProps) {
  await renderEditorOnRequest();
  const { slug } = await params;
  return getReplicationsGalleryMetadata(
    parseReplicationViewerSlug(new URLSearchParams({ viewer: slug })),
  );
}

export default async function ReplicationViewerPage({ params }: ReplicationViewerPageProps) {
  await renderEditorOnRequest();
  const { slug } = await params;
  const viewerSlug = parseReplicationViewerSlug(new URLSearchParams({ viewer: slug }));
  if (!viewerSlug) notFound();
  return <ReplicationsGalleryRoute viewerSlug={viewerSlug} />;
}
