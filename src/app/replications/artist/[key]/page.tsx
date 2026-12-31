import type { Metadata } from "next";

import {
  getReplicationArtistMetadata,
  ReplicationArtistRoute,
} from "./_components/ReplicationArtistRoute";
import { renderEditorOnRequest, routeStaticParams, EDITOR_DYNAMIC_PROBE } from "@server/next/staticParams";

export const revalidate = 86400;
export const dynamicParams = true;

export async function generateStaticParams() {
  return routeStaticParams({ key: EDITOR_DYNAMIC_PROBE }, () => []);
}

type ArtistFocusPageProps = {
  params: Promise<{ key: string; viewer?: string }>;
};

export async function generateMetadata({
  params,
}: ArtistFocusPageProps): Promise<Metadata> {
  await renderEditorOnRequest();
  const { key, viewer } = await params;
  return getReplicationArtistMetadata(key, null, viewer);
}

export default async function ReplicationArtistPage({
  params,
}: ArtistFocusPageProps) {
  await renderEditorOnRequest();
  const { key } = await params;
  return <ReplicationArtistRoute artistKey={key} />;
}
