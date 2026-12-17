import {
  getReplicationsGalleryMetadata,
  ReplicationsGalleryRoute,
} from "@/app/replications/(tabs)/_components/ReplicationsGalleryRoute";
import { readerParams, type ReaderProps } from "../../reader";

export async function generateMetadata({ params }: ReaderProps) {
  await readerParams(params);
  return getReplicationsGalleryMetadata(null);
}

export default async function LocalizedReplicationsPage({ params }: ReaderProps) {
  const { locale } = await readerParams(params);
  return <ReplicationsGalleryRoute viewerSlug={null} locale={locale} />;
}
