import { notFound } from "next/navigation";

import { readerParams, type ReaderProps } from "../../../reader";
import { substanceIndexViewFromSlug, substanceIndexViewPath } from "@/utils/indexViewRoutes";
import {
  getSubstancesIndexMetadata,
  SubstancesIndexRoute,
} from "@/app/substances/_components/SubstancesIndexRoute";

type LocalizedSubstanceGroupPageProps = ReaderProps<{ groupSlug: string }>;

export async function generateMetadata({ params }: LocalizedSubstanceGroupPageProps) {
  const { groupSlug } = await readerParams(params);
  const initialView = substanceIndexViewFromSlug(groupSlug);
  if (!initialView) {
    notFound();
  }
  const englishPathname = substanceIndexViewPath(initialView);
  return getSubstancesIndexMetadata(englishPathname);
}

export default async function LocalizedSubstanceGroupPage({ params }: LocalizedSubstanceGroupPageProps) {
  const { groupSlug } = await readerParams(params);
  const initialView = substanceIndexViewFromSlug(groupSlug);
  if (!initialView) {
    notFound();
  }
  const englishPathname = substanceIndexViewPath(initialView);

  return <SubstancesIndexRoute initialView={initialView} pathname={englishPathname} />;
}
