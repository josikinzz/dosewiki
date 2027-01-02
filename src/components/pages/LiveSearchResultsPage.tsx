"use client";

import { useEffect, useState } from "react";
import type { SearchSuggestion } from "@/data/builders/search";
import { SearchEmptyState } from "@/components/common/SearchEmptyState";
import { FocusedSearchResultsPage } from "@/components/pages/FocusedSearchResultsPage";
import { useGlobalSearchSuggestions } from "@/components/common/useGlobalSearchSuggestions";
import { Surface } from "@/components/ui/surface";
import { SITE_FLAVOR_CONFIG } from "@/config/siteFlavor";
import { useT, useUiLocale } from "@/i18n/client";
import { useSearchManifestIndex } from "@/hooks/useSearchManifest";
import { useLiveSearchQuery } from "@/components/common/LiveSearchQuery";

const RESULT_LIMIT = 60;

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
  const { suggestions, isUpdatingSuggestions, hasFailed, retry } = useGlobalSearchSuggestions({
    isActiveSearch: trimmed.length > 0,
    query: trimmed,
    limit: RESULT_LIMIT,
    initialQuery,
    initialResults,
    loadManifestOnActivate: false,
  });

  const foundNothing = trimmed.length > 0 && !isUpdatingSuggestions && !hasFailed && suggestions.length === 0;
  const names = useSearchManifestIndex(foundNothing, useUiLocale());
  const spelling = foundNothing ? names?.suggestSpelling(trimmed) : undefined;

  // Arriving with nothing to search for: put the cursor where the page points.
  useEffect(() => {
    if (!trimmed && window.matchMedia("(pointer: fine)").matches) {
      document.querySelector<HTMLInputElement>('header input[type="search"]')?.focus({ preventScroll: true });
    }
  }, [trimmed]);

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
                "Find substances, effects, experience reports and contributors.",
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
      hasFailed={hasFailed}
      onRetry={retry}
      limit={RESULT_LIMIT}
      spelling={spelling}
    />
  );
}
