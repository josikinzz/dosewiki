import { readerParams, type ReaderProps } from "../reader";
import { SUBSTANCE_INDEX_DEFAULT_VIEW, substanceIndexViewPath } from "@/utils/indexViewRoutes";
import {
  getSubstancesIndexMetadata,
  SubstancesIndexRoute,
} from "@/app/substances/_components/SubstancesIndexRoute";

const ENGLISH_PATHNAME = substanceIndexViewPath(SUBSTANCE_INDEX_DEFAULT_VIEW);

export async function generateMetadata({ params }: ReaderProps) {
  await readerParams(params);
  return getSubstancesIndexMetadata(ENGLISH_PATHNAME);
}

export default async function LocalizedSubstancesPage({ params }: ReaderProps) {
  await readerParams(params);

  return <SubstancesIndexRoute initialView={SUBSTANCE_INDEX_DEFAULT_VIEW} pathname={ENGLISH_PATHNAME} />;
}
