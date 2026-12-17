import {
  getReplicationAudioMetadata,
  ReplicationAudioRoute,
} from "@/app/replications/(tabs)/_components/ReplicationAudioRoute";
import { readerParams, type ReaderProps } from "../../../reader";

export async function generateMetadata({ params }: ReaderProps) {
  await readerParams(params);
  return getReplicationAudioMetadata();
}

export default async function LocalizedReplicationAudioPage({ params }: ReaderProps) {
  const { locale } = await readerParams(params);
  return <ReplicationAudioRoute locale={locale} />;
}
