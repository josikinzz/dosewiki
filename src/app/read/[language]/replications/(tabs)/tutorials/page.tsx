import {
  getReplicationTutorialsMetadata,
  ReplicationTutorialsRoute,
} from "@/app/replications/(tabs)/_components/ReplicationTutorialsRoute";
import { readerParams, type ReaderProps } from "../../../reader";

export async function generateMetadata({ params }: ReaderProps) {
  await readerParams(params);
  return getReplicationTutorialsMetadata();
}

export default async function LocalizedReplicationTutorialsPage({ params }: ReaderProps) {
  await readerParams(params);
  return <ReplicationTutorialsRoute />;
}
