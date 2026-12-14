import type { Metadata } from "next";

import {
  getReplicationArtistMetadata,
  ReplicationArtistRoute,
} from "@/app/replications/artist/[key]/_components/ReplicationArtistRoute";
import { readerParams, type ReaderProps } from "../../../reader";

type LocalizedArtistPageProps = ReaderProps<{ key: string }>;

export async function generateMetadata({ params }: LocalizedArtistPageProps): Promise<Metadata> {
  const { key, locale } = await readerParams(params);
  return getReplicationArtistMetadata(key, locale);
}

export default async function LocalizedReplicationArtistPage({ params }: LocalizedArtistPageProps) {
  const { key, locale } = await readerParams(params);
  return <ReplicationArtistRoute artistKey={key} locale={locale} />;
}
