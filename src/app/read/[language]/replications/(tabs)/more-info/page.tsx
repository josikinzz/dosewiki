import {
  getReplicationsInfoMetadata,
  ReplicationsInfoRoute,
} from "@/app/replications/(tabs)/_components/ReplicationsInfoRoute";
import { readerParams, type ReaderProps } from "../../../reader";

export async function generateMetadata({ params }: ReaderProps) {
  await readerParams(params);
  return getReplicationsInfoMetadata();
}

export default async function LocalizedReplicationsInfoPage({ params }: ReaderProps) {
  await readerParams(params);
  return <ReplicationsInfoRoute />;
}
