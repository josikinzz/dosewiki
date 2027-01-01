import { Suspense } from "react";

import { LiveSearchResultsPage } from "@/components/pages/LiveSearchResultsPage";
import { readerParams, type ReaderProps } from "../reader";
import { getPublicSearchSuggestions } from "@server/data/publicLibrary";
import { getSearchIndexMetadata, searchQueryFromParam } from "@/app/search/_components/searchIndexMetadata";

type LocalizedSearchPageProps = ReaderProps & {
  searchParams?: Promise<{
    q?: string | string[];
  }>;
};

export async function generateMetadata({ params, searchParams }: LocalizedSearchPageProps) {
  await readerParams(params);
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  return getSearchIndexMetadata(searchQueryFromParam(resolvedSearchParams?.q), { mirror: true });
}

export default async function LocalizedSearchPage({ params, searchParams }: LocalizedSearchPageProps) {
  const { locale } = await readerParams(params);
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const query = searchQueryFromParam(resolvedSearchParams?.q);
  const initialResults = query ? await getPublicSearchSuggestions(query, 60, locale.code) : [];

  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <LiveSearchResultsPage initialQuery={query} initialResults={initialResults} />
    </Suspense>
  );
}
