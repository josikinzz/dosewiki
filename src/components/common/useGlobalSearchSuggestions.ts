import { useCallback, useEffect, useMemo, useState } from "react";
import type { SearchSuggestion } from "../../data/builders/search";
import { useUiLocale } from "../../i18n/client";
import { useSearchManifestIndex } from "../../hooks/useSearchManifest";

const MAX_SUGGESTIONS = 8;

const SERVER_REFINE_DELAY_MS = 400;

const SEARCH_SUGGESTIONS_MAX_ENTRIES = 100;
const SEARCH_SUGGESTIONS_TTL_MS = 5 * 60 * 1000;
const searchSuggestionsCache = new Map<string, {
  results: SearchSuggestion[];
  expiresAt: number;
}>();
const searchSuggestionsInflight = new Map<string, Promise<SearchSuggestion[]>>();

const buildCacheKey = (trimmed: string, limit: number, locale: string) =>
  `${locale}::${trimmed.toLowerCase()}::${limit}`;

const findPrefixSuggestions = (
  trimmed: string,
  limit: number,
  locale: string,
): SearchSuggestion[] | undefined => {
  for (let length = trimmed.length - 1; length > 0; length -= 1) {
    const cached = searchSuggestionsCache.get(
      buildCacheKey(trimmed.slice(0, length), limit, locale),
    );
    if (cached) {
      return cached.results;
    }
  }
  return undefined;
};

type UseGlobalSearchSuggestionsArgs = {
  isActiveSearch: boolean;
  query: string;
  limit?: number;
  initialResults?: SearchSuggestion[];
  initialQuery?: string;
  loadManifestOnActivate?: boolean;
};

export function useGlobalSearchSuggestions({
  isActiveSearch,
  query,
  limit = MAX_SUGGESTIONS,
  initialResults = [],
  initialQuery = "",
  loadManifestOnActivate = true,
}: UseGlobalSearchSuggestionsArgs) {
  const locale = useUiLocale();
  const trimmed = query.trim();
  const resolvedLimit = Math.min(Math.max(limit, 1), 80);
  const isSearching = isActiveSearch && trimmed.length > 0;
  const cacheKey = buildCacheKey(trimmed, resolvedLimit, locale);

  const manifestIndex = useSearchManifestIndex(isActiveSearch, locale, loadManifestOnActivate);
  const [serverResults, setServerResults] = useState<{
    key: string;
    results: SearchSuggestion[];
  } | null>(null);
  const [requestState, setRequestState] = useState<{ key: string; status: "pending" | "done" | "failed" } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isCleared, setIsCleared] = useState(false);
  const initialCacheKey = buildCacheKey(initialQuery.trim(), resolvedLimit, locale);
  // The server already searched for this query, so its answer needs no refresh.
  const seededResults =
    initialQuery.trim() && cacheKey === initialCacheKey ? initialResults : undefined;
  const isSeeded = seededResults !== undefined;

  const localResults = useMemo(() => {
    if (!manifestIndex || !isSearching) {
      return null;
    }
    return manifestIndex.query(trimmed, { limit: resolvedLimit });
  }, [manifestIndex, isSearching, trimmed, resolvedLimit]);
  // Keyword matches rank below every identity match, so a full local page is
  // exactly what the server would return.
  const localSatisfies = localResults !== null && localResults.length >= resolvedLimit;

  useEffect(() => {
    setIsCleared(false);
  }, [trimmed, isActiveSearch]);

  useEffect(() => {
    if (!isSearching) {
      setRequestState(null);
      return;
    }
    if (localSatisfies || isSeeded) {
      setRequestState({ key: cacheKey, status: "done" });
      return;
    }

    const cached = searchSuggestionsCache.get(cacheKey);
    if (cached) {
      setServerResults({ key: cacheKey, results: cached.results });
      if (cached.expiresAt > Date.now()) {
        setRequestState({ key: cacheKey, status: "done" });
        return;
      }
    }

    let disposed = false;
    setRequestState({ key: cacheKey, status: "pending" });

    const runRequest = async () => {
      try {
        let request = searchSuggestionsInflight.get(cacheKey);

        if (!request) {
          request = fetch(
            `/api/search-suggestions?q=${encodeURIComponent(trimmed)}&limit=${resolvedLimit}&locale=${encodeURIComponent(locale)}`,
          )
            .then(async (response) => {
              if (!response.ok) {
                throw new Error(`Suggestion request failed: ${response.status}`);
              }

              const data = (await response.json()) as { results?: SearchSuggestion[] };
              const results = data.results ?? [];
              searchSuggestionsCache.delete(cacheKey);
              searchSuggestionsCache.set(cacheKey, {
                results,
                expiresAt: Date.now() + SEARCH_SUGGESTIONS_TTL_MS,
              });
              while (searchSuggestionsCache.size > SEARCH_SUGGESTIONS_MAX_ENTRIES) {
                searchSuggestionsCache.delete(searchSuggestionsCache.keys().next().value!);
              }
              return results;
            })
            .finally(() => {
              searchSuggestionsInflight.delete(cacheKey);
            });

          searchSuggestionsInflight.set(cacheKey, request);
        }

        const nextResults = await request;

        if (!disposed) {
          setServerResults({ key: cacheKey, results: nextResults });
          setRequestState({ key: cacheKey, status: "done" });
        }
      } catch {
        if (!disposed) {
          setServerResults(null);
          setRequestState({ key: cacheKey, status: "failed" });
        }
      }
    };

    const timer = setTimeout(() => {
      void runRequest();
    }, SERVER_REFINE_DELAY_MS);

    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [attempt, cacheKey, isSearching, isSeeded, locale, localSatisfies, resolvedLimit, trimmed]);

  const clearSuggestions = useCallback(() => {
    setIsCleared(true);
  }, []);

  const retry = useCallback(() => {
    setAttempt((count) => count + 1);
  }, []);

  const hasFailed = isSearching && !isCleared && requestState?.key === cacheKey && requestState.status === "failed";

  const suggestions = useMemo(() => {
    if (!isSearching || isCleared) {
      return [];
    }
    if (serverResults?.key === cacheKey) {
      return serverResults.results;
    }
    const known = searchSuggestionsCache.get(cacheKey)?.results ?? seededResults ?? localResults;
    return known ?? (hasFailed ? undefined : findPrefixSuggestions(trimmed, resolvedLimit, locale)) ?? [];
  }, [
    cacheKey,
    hasFailed,
    isCleared,
    isSearching,
    localResults,
    seededResults,
    locale,
    resolvedLimit,
    serverResults,
    trimmed,
  ]);

  const isUpdatingSuggestions =
    isSearching &&
    !isCleared &&
    !localSatisfies &&
    !isSeeded &&
    (searchSuggestionsCache.get(cacheKey)?.expiresAt ?? 0) <= Date.now() &&
    (requestState?.key !== cacheKey || requestState.status === "pending");

  return {
    suggestions,
    isUpdatingSuggestions,
    hasFailed,
    retry,
    clearSuggestions,
  };
}
