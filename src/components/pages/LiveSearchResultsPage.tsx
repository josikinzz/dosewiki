"use client";

import { useState } from "react";
import type { SearchSuggestion } from "@/data/builders/search";
import { SearchEmptyState } from "@/components/common/SearchEmptyState";
import { FocusedSearchResultsPage } from "@/components/pages/FocusedSearchResultsPage";
import { useGlobalSearchSuggestions } from "@/components/common/useGlobalSearchSuggestions";
import { Surface } from "@/components/ui/surface";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { useT } from "@/i18n/client";
import { useLiveSearchQuery } from "@/components/common/LiveSearchQuery";

interface LiveSearchResultsPageProps {
  initialQuery: string;
  initialResults?: SearchSuggestion[];
}

// The header search updates the chrome query before the server round trip, so
// typing renders local results at once. A server navigation that lands on a
// different query (a link or redirect) wins until the reader types again.
function useTypedSearchQuery(initialQuery: string): string {
  const liveQuery = useLiveSearchQuery();
  const [tracked, setTracked] = useState({ liveQuery, initialQuery, preferLive: false });
  let { preferLive } = tracked;
  if (tracked.liveQuery !== liveQuery || tracked.initialQuery !== initialQuery) {
    preferLive =
      tracked.liveQuery !== liveQuery
        ? liveQuery !== null
        : preferLive && liveQuery === initialQuery;
    setTracked({ liveQuery, initialQuery, preferLive });
  }
  return preferLive && liveQuery !== null ? liveQuery : initialQuery;
}

export function LiveSearchResultsPage({ initialQuery, initialResults = [] }: LiveSearchResultsPageProps) {
  const t = useT();
  const query = useTypedSearchQuery(initialQuery);
  const trimmed = query.trim();
  const { suggestions, isUpdatingSuggestions } = useGlobalSearchSuggestions({
    isActiveSearch: trimmed.length > 0,
    query: trimmed,
    limit: 60,
    initialQuery,
    initialResults,
    loadManifestOnActivate: false,
  });

  if (!trimmed) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="theme-page-shell theme-search-page-shell min-h-screen px-4 py-6 focus:outline-none sm:px-6 lg:px-8"
      >
        <section className="mx-auto flex w-full max-w-[62rem] flex-col">
          <Surface
            variant="public"
            padding="none"
            radius="xl"
            className="theme-feedback-enter p-6 shadow-[var(--theme-elevation-xl)] ring-1 backdrop-blur-xl sm:p-8"
          >
            <SearchEmptyState
              icon="lucide:search"
              title={t("Search {{siteName}}", { siteName: SITE_FLAVOR_CONFIG.name })}
              description={t(
                "Start typing in the header to find substances, effects, reports, and profiles.",
              )}
            />
          </Surface>
        </section>
      </main>
    );
  }

  return (
    <FocusedSearchResultsPage
      query={trimmed}
      results={suggestions}
      isLoading={isUpdatingSuggestions}
    />
  );
}
