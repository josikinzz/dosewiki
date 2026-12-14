"use client";

import "@/styles/article-hero.css";
import "@/styles/article-infobox.css";
import "@/styles/substance-cards.css";
import "@/styles/substance-disclosures.css";
import "@/styles/substance-index.css";
import "@/styles/article-effects.css";
import "@/styles/article-toc.css";
import "@/styles/article-details.css";
import "@/styles/article-flow.css";
import "@/styles/article-safety.css";
import "@/styles/article-pharmacology.css";
import "@/styles/article-reading.css";
import { useMemo, useRef } from "react";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StylePicker } from "@/features/appearance/StylePicker";
import { SchemeToggle } from "@/features/appearance/SchemeToggle";
import { EditorBackLink, EditorSelect } from "@/features/dev/components";

import { StoryCard } from "./components/CatalogPrimitives";
import { IntentGuide } from "./components/IntentGuide";
import { KitLink, KitNavigation } from "./components/KitLink";
import { TokenShowcase } from "./components/TokenShowcase";
import { storiesByTier } from "./registry";
import { exactExport } from "./registry/imports";
import { KIT_TIERS, type StoryDef } from "./registry/types";
import { useKitNavigation } from "./useKitNavigation";

const groups = KIT_TIERS.map((tier) => ({ ...tier, stories: storiesByTier(tier.id) }));
const linkStyle = "theme-focus-ring theme-text-secondary block rounded-control px-2 py-1.5 text-sm wrap-anywhere hover:bg-dose-surface-muted hover:text-dose-accent-strong aria-[current]:bg-dose-surface-muted aria-[current]:font-semibold aria-[current]:text-dose-accent-strong [@media(pointer:coarse)]:py-3";

export function KitCatalog() {
  const { query, filter, target, jump, directory } = useKitNavigation();
  const filterRef = useRef<HTMLInputElement>(null);
  const term = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!term) return groups;
    const rank = (story: StoryDef) => exactExport(story, term) ? 0 : 1;
    return groups.map((group) => ({
      ...group,
      stories: group.stories.filter((story) =>
        [story.name, story.summary, ...story.exports].join(" ").toLowerCase().includes(term),
      ).sort((a, b) => rank(a) - rank(b)),
    })).filter((group) => group.stories.length > 0)
      .sort((a, b) => rank(a.stories[0]) - rank(b.stories[0]));
  }, [term]);
  const count = filtered.reduce((total, group) => total + group.stories.length, 0);

  function clearFilter() {
    filter("");
    filterRef.current?.focus();
  }

  return (
    <KitNavigation.Provider value={jump}>
      <div className="theme-text-primary min-h-dvh bg-[var(--theme-body-bg)]">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-6 px-4 py-4 sm:px-6 lg:flex-row lg:gap-10 lg:px-8 lg:py-8">
          <aside id="kit-controls" tabIndex={-1} aria-label="Kit controls" className="flex min-w-0 scroll-mt-[calc(var(--site-header-height)+1rem)] flex-col gap-3 lg:sticky lg:top-[calc(var(--site-header-height)+1rem)] lg:h-[calc(100dvh-var(--site-header-height)-2rem)] lg:w-60 lg:shrink-0">
            <EditorBackLink className="theme-focus-ring self-start rounded-control" />
            <label className="type-control-label theme-text-secondary -mb-1" htmlFor="kit-filter">Filter components</label>
            <div className="relative">
              <Icon icon="lucide:search" size={16} className="theme-text-muted pointer-events-none absolute top-1/2 left-3 -translate-y-1/2" />
              <Input
                ref={filterRef}
                type="search"
                inputSize="sm"
                id="kit-filter"
                placeholder="Name, export or summary…"
                value={query}
                onChange={(event) => filter(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && query) clearFilter();
                }}
                className="pr-11 pl-9"
              />
              {query ? (
                <Button
                  type="button"
                  variant="iconClose"
                  size="icon"
                  aria-label="Clear filter"
                  className="absolute top-0 right-0"
                  onClick={clearFilter}
                >
                  <Icon icon="lucide:x" />
                </Button>
              ) : null}
            </div>
            <div className="grid w-full grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-center gap-3 sm:max-w-[22rem] lg:grid-cols-1 lg:gap-2">
              <StylePicker />
              <SchemeToggle />
            </div>
            <nav ref={directory} aria-label="Component directory" className="hidden min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain py-1 pr-3 pl-1 lg:flex">
              {!term ? (
                <div>
                  <KitLink href="#which-one" aria-current={target === "which-one" ? "location" : undefined} className={linkStyle}>Component guide</KitLink>
                  <KitLink href="#tokens" aria-current={target === "tokens" ? "location" : undefined} className={linkStyle}>Design tokens</KitLink>
                </div>
              ) : null}
              {filtered.map((group) => (
                <div key={group.id}>
                  <div className="type-meta-label theme-text-muted mb-1 flex justify-between px-2">
                    <span>{group.label}</span>
                    <span className="tabular-nums tracking-normal">{group.stories.length}</span>
                  </div>
                  {group.stories.map((story) => (
                    <KitLink key={story.id} href={`#${story.id}`} aria-current={target === story.id ? "location" : undefined} className={linkStyle}>{story.name}</KitLink>
                  ))}
                </div>
              ))}
            </nav>
          </aside>
          <main id="main-content" className="flex min-w-0 flex-1 flex-col gap-7 pb-12 lg:gap-9">
            <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h1 className="type-doc-title">UI kit</h1>
              <span role="status" className="theme-text-muted text-sm tabular-nums">
                {count} {count === 1 ? "story" : "stories"}
              </span>
            </header>
            <div className="sticky top-[var(--site-header-height)] z-10 flex items-center gap-2 bg-[var(--theme-body-bg)] py-2 lg:hidden">
              <EditorSelect
                aria-label="Jump to component"
                placeholder="Jump to component"
                value=""
                disabled={!count}
                onChange={(event) => jump(event.currentTarget.value)}
              >
                {!term ? (
                  <optgroup label="Overview">
                    <option value="which-one">Component guide</option>
                    <option value="tokens">Design tokens</option>
                  </optgroup>
                ) : null}
                {filtered.map((group) => (
                  <optgroup key={group.id} label={group.label}>
                    {group.stories.map((story) => <option key={story.id} value={story.id}>{story.name}</option>)}
                  </optgroup>
                ))}
              </EditorSelect>
              <Button variant="ghost" size="sm" className="min-w-11 shrink-0" asChild>
                <KitLink href="#kit-controls" title="Kit controls">
                  <Icon icon="lucide:arrow-up" size={16} />
                  <span className="max-[23rem]:sr-only">Kit controls</span>
                </KitLink>
              </Button>
            </div>
            {!term ? (
              <>
                <IntentGuide />
                <TokenShowcase />
              </>
            ) : null}
            {filtered.map((group) => (
              <section key={group.id} className="flex min-w-0 flex-col gap-8">
                <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <h2 className="type-doc-section-title theme-accent-heading">{group.label}</h2>
                  <p className="theme-text-muted text-sm">{group.blurb}</p>
                </header>
                {group.stories.map((story) => (
                  <StoryCard key={story.id} story={story} term={term} activateExamples={Boolean(term) || target === story.id} />
                ))}
              </section>
            ))}
            {!count ? (
              <div className="flex flex-col items-start gap-4 border-t border-[var(--theme-border-subtle)] py-6">
                <p className="theme-text-secondary text-sm wrap-anywhere">No components match “{query}”.</p>
                <Button variant="outline" size="sm" onClick={clearFilter}>Clear filter</Button>
              </div>
            ) : null}
          </main>
        </div>
      </div>
    </KitNavigation.Provider>
  );
}
