"use client";

import { useEffect, useId, useRef, useState } from "react";
import { SmartLink } from "@/components/common/SmartLink";
import { HighlightedText } from "@/components/common/HighlightedText";
import { Icon, type IconName } from "@/components/common/Icon";
import { SearchEmptyState } from "@/components/common/SearchEmptyState";
import { SearchingIndicator } from "@/components/common/SearchingIndicator";
import { proseLinkClassName } from "@/components/common/ProseLink";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import type { SearchEntryType, SearchSuggestion } from "@/data/builders/search";
import { nameMatches } from "@/data/builders/searchMatching";
import { useT } from "@/i18n/client";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { publicHref } from "@/utils/publicHref";
import { icons } from "@/utils/iconNames";
import { effectIconName, substanceIconName } from "@/utils/josieIcons";

interface FocusedSearchResultsPageProps {
  query: string;
  results: SearchSuggestion[];
  isLoading?: boolean;
  /** The server read failed, so a short or empty list is not the whole answer. */
  hasFailed?: boolean;
  onRetry?: () => void;
  /** The most results a search returns. */
  limit: number;
  spelling?: string;
}

const getMatchHref = (match: SearchSuggestion) => {
  switch (match.type) {
    case "substance":
      return publicHref.substance(match.slug);
    case "category":
      return publicHref.category(match.slug);
    case "effect":
      return publicHref.effect(match.slug);
    case "report":
      return publicHref.report(match.slug);
    case "profile":
      return publicHref.contributor(match.slug);
    default:
      return publicHref.search();
  }
};

const getSuggestionIcon = (match: SearchSuggestion): IconName => {
  switch (match.type) {
    case "substance":
      return substanceIconName(match.slug) ?? icons.substanceIndex;
    case "category":
      return match.icon ?? "lucide:layers";
    case "effect":
      return effectIconName(match.slug) ?? icons.subjectiveEffectIndex;
    case "report":
      return match.icon ?? icons.fileSignature;
    case "profile":
      return "lucide:user";
    default:
      return "lucide:search";
  }
};

const SYSTEMATIC_NAME = /[[\]{}]|\(\d|\d,\d|\b[A-Z],[A-Z]\b|-\(|\)-/;

/** Names that match the search, then everyday names; systematic names only when nothing else exists. */
const pickAliases = (aliases: readonly string[], query: string): string[] => {
  const matching = query ? aliases.filter((alias) => nameMatches(alias, query)) : [];
  const others = aliases.filter((alias) => !matching.includes(alias));
  const everyday = others.filter((alias) => alias.length <= 32 && !SYSTEMATIC_NAME.test(alias));
  const picked = [...matching, ...everyday];
  return (picked.length > 0 ? picked : others).slice(0, 4);
};

const getAliasPreview = (match: SearchSuggestion, query: string) =>
  match.type === "report"
    ? match.secondary ?? ""
    : match.type === "substance" && match.aliases
      ? pickAliases(match.aliases, query).join(" · ")
      : "";

const getDescriptionText = (match: SearchSuggestion) =>
  match.type === "report" ? match.description : match.description ?? match.secondary;

const groupHeading = (type: SearchEntryType, t: ReturnType<typeof useT>) => {
  switch (type) {
    case "substance":
      return t("Substances");
    case "report":
      return t("Experience reports");
    case "effect":
      return t("Effects");
    case "profile":
      return t("Contributors");
    case "category":
      return t("Categories");
  }
};

/** Results arrive ranked, so the group holding the best match comes first. */
const groupSearchResults = (results: SearchSuggestion[]) => {
  const groups = new Map<SearchEntryType, SearchSuggestion[]>();
  for (const result of results) {
    groups.set(result.type, [...(groups.get(result.type) ?? []), result]);
  }
  return Array.from(groups, ([type, groupResults]) => ({ type, results: groupResults }));
};

const RESULT_CARD_CLASS = "p-2 shadow-[var(--theme-elevation-xl)] ring-1 backdrop-blur-xl";

export function FocusedSearchResultsPage({
  query,
  results,
  isLoading = false,
  hasFailed = false,
  onRetry,
  limit,
  spelling,
}: FocusedSearchResultsPageProps) {
  const t = useT();
  const headingIdPrefix = useId();
  const trimmed = query.trim();
  const [visibleResults, setVisibleResults] = useState(results);
  const resultRegionRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = usePrefersReducedMotion();

  if (results !== visibleResults && (!isLoading || results.length > 0)) {
    setVisibleResults(results);
  }

  const displayedResults = isLoading && results.length === 0 ? visibleResults : results;
  const resultGroups = groupSearchResults(displayedResults);
  const highlightQuery = isLoading ? "" : trimmed;
  const topResult = isLoading ? undefined : displayedResults[0];
  const bestMatchId =
    topResult && [topResult.label, ...(topResult.aliases ?? [])].some((name) => nameMatches(name, trimmed))
      ? topResult.id
      : null;
  const showsMessage = displayedResults.length === 0;
  const count = displayedResults.length;
  const status = isLoading
    ? `${t("Searching for “{{query}}”", { query: trimmed })}…`
    : showsMessage
      ? hasFailed
        ? t("Search isn’t working right now")
        : t("No matches for “{{query}}”", { query: trimmed })
      : count >= limit
        ? t("Top {{count}} results for “{{query}}”", { count, query: trimmed })
        : t(count === 1 ? "{{count}} result for “{{query}}”" : "{{count}} results for “{{query}}”", { count, query: trimmed });
  const settledOnArrival = useRef(!isLoading);

  useEffect(() => {
    const region = resultRegionRef.current;
    if (settledOnArrival.current) {
      settledOnArrival.current = false;
      return;
    }
    if (
      isLoading ||
      prefersReducedMotion ||
      !region?.animate ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const animation = region.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 160, easing: "ease-out" },
    );
    return () => animation.cancel();
  }, [isLoading, prefersReducedMotion, results, trimmed]);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="theme-page-shell theme-search-page-shell min-h-screen px-4 py-6 focus:outline-none sm:px-6 lg:px-8"
    >
      <section className="mx-auto flex w-full max-w-[62rem] flex-col gap-4">
        {showsMessage && !isLoading ? null : (
          <h1 className="sr-only">{t("Results for “{{query}}”", { query: trimmed })}</h1>
        )}
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className={showsMessage ? "sr-only" : "theme-search-suggestion-secondary min-h-5 text-sm leading-5 [overflow-wrap:anywhere]"}
        >
          {status}
        </div>
        {hasFailed && !showsMessage ? (
          <p className="theme-search-suggestion-secondary flex flex-wrap items-center gap-x-3 gap-y-2 text-sm leading-5">
            {t("Some results didn’t load.")}
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>{t("Try again")}</Button>
          </p>
        ) : null}
        <div ref={resultRegionRef} aria-busy={isLoading} className="flex flex-col gap-4">
        {isLoading && showsMessage ? (
          <Surface variant="public" padding="none" radius="xl" className={RESULT_CARD_CLASS}>
            <SearchingIndicator className="theme-feedback-enter px-6 py-10" />
          </Surface>
        ) : showsMessage ? (
          <Surface variant="public" padding="none" radius="xl" className={RESULT_CARD_CLASS}>
            {hasFailed ? (
              <SearchEmptyState
                icon="lucide:triangle-alert"
                title={t("Search isn’t working right now")}
                description={t("Check your connection and try again.")}
                action={<Button type="button" variant="accent" onClick={onRetry}>{t("Try again")}</Button>}
                className="px-6 py-10"
              />
            ) : (
              <SearchEmptyState
                icon="lucide:search-x"
                title={t("No matches for “{{query}}”", { query: trimmed })}
                description={
                  <>
                    {spelling ? (
                      <SmartLink href={publicHref.search(spelling)} className={`${proseLinkClassName} mb-2 block text-base`}>
                        {t("Did you mean {{name}}?", { name: spelling })}
                      </SmartLink>
                    ) : null}
                    {t("Check the spelling, or browse:")}{" "}
                    <SmartLink href={publicHref.substances()} className={proseLinkClassName}>{t("Substances")}</SmartLink>
                    {" · "}
                    <SmartLink href={publicHref.effects()} className={proseLinkClassName}>{t("Effects")}</SmartLink>
                    {" · "}
                    <SmartLink href={publicHref.reports()} className={proseLinkClassName}>{t("Experience reports")}</SmartLink>
                  </>
                }
                className="px-6 py-10"
              />
            )}
          </Surface>
        ) : (
          resultGroups.map((group) => (
            <Surface
              key={group.type}
              variant="public"
              padding="none"
              radius="xl"
              className={RESULT_CARD_CLASS}
            >
              <h2 id={`${headingIdPrefix}-${group.type}`} className="type-meta-label theme-text-muted px-4 pb-1 pt-3 sm:px-5">
                {groupHeading(group.type, t)}
              </h2>
              <ul aria-labelledby={`${headingIdPrefix}-${group.type}`}>
                {group.results.map((match, index) => {
                  const aliasPreview = getAliasPreview(match, highlightQuery);
                  const descriptionText = getDescriptionText(match);
                  const isBestMatch = match.id === bestMatchId && Boolean(trimmed);
                  return (
                    <li key={match.id}>
                      {index > 0 ? (
                        <div className="theme-search-result-divider mx-4 my-1.5 h-px w-auto" />
                      ) : null}
                      <SmartLink
                        href={getMatchHref(match)}
                        className="theme-search-suggestion flex h-auto w-full items-start gap-2.5 whitespace-normal rounded-card border border-transparent bg-transparent px-4 py-4 text-start text-sm transition-[background-color,border-color,box-shadow,color] duration-fast theme-focus-ring sm:px-5"
                        data-highlighted={isBestMatch}
                      >
                        <span className="theme-search-suggestion-icon -my-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-control">
                          <Icon icon={getSuggestionIcon(match)} size={16} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <HighlightedText
                            text={match.label}
                            query={highlightQuery}
                            className="theme-search-suggestion-title block text-base font-semibold leading-6 [overflow-wrap:anywhere]"
                            markClassName="theme-search-highlight-mark"
                          />
                          {aliasPreview ? (
                            <HighlightedText
                              text={aliasPreview}
                              query={highlightQuery}
                              className="theme-search-suggestion-aliases block truncate text-xs font-medium leading-5"
                              markClassName="theme-search-highlight-mark"
                            />
                          ) : null}
                          {descriptionText ? (
                            <HighlightedText
                              text={descriptionText}
                              query={highlightQuery}
                              className="theme-search-suggestion-secondary mt-1 line-clamp-2 text-sm leading-6"
                              markClassName="theme-search-highlight-mark"
                            />
                          ) : null}
                        </div>
                        {isBestMatch ? (
                          <span
                            className="theme-search-best-match theme-control-pill -my-0.5 hidden h-7 w-7 shrink-0 items-center justify-center rounded-full sm:inline-flex"
                            aria-label={t("Best match")}
                            title={t("Best match")}
                          >
                            <Icon icon="lucide:star" size={14} />
                          </span>
                        ) : null}
                      </SmartLink>
                    </li>
                  );
                })}
              </ul>
            </Surface>
          ))
        )}
        </div>
      </section>
    </main>
  );
}
