"use client";

import { DevToolSection } from "@/features/dev/pages/DevToolSection";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { TOUCH_ICON } from "@/components/ui/touchTargets";
import {
  EditorPanel,
  EditorStatusPill,
  LoadErrorState,
  isTextEntryTarget,
  useDevShortcuts,
  useDirtyGuard,
  useUnsavedWork,
} from "@/features/dev/components";
import { RowSkeletons } from "@/features/dev/tools/home/homeParts";
import { fetchMyWork } from "@/features/dev/tools/home/homeRequests";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { ARTICLE_SAVE_MODES, type ArticleSaveMode } from "@/features/article/editing/articleSessionModel";
import { cn } from "@/lib/utils";
import { viewToPath } from "@/utils/routing";
import { resolveEditorArticleSlug } from "../../context/devModeUtils";
import { resolveSessionRole } from "@/lib/auth/roles";
import { getDefaultEditorialReview, isDirectUrlOnlySubstance, type SubstanceArticle } from "@/schema";
import type { DraftNavigationGuard } from "@/features/contextual-editing/context";
import ArticleContextBridge from "@/features/article/editing/ArticleContextBridge.editor";
import { ArticleLayout } from "@/features/article/components/ArticleLayout";
import { useDevMode } from "../../context/DevModeContext";
import { SubstanceListColumn } from "./SubstanceListColumn";
import {
  filterRows,
  REVIEW_STATUS_META,
  reviewCounts as countReviews,
  viewCounts as countViews,
  workBySlug,
  type ArticleWork,
  type ReviewFilter,
  type SortOrder,
  type SubstanceRow,
  type SubstanceView,
} from "./substanceListModel";
import type { SubstanceEditorTabProps } from "./types";

const REVIEW_FALLBACK = getDefaultEditorialReview().status;

function useArticleWork() {
  const [work, setWork] = useState<Map<string, ArticleWork> | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const request = useRef(0);
  const load = useCallback(() => {
    const id = ++request.current;
    setStatus("loading");
    fetchMyWork()
      .then((answer) => {
        if (id !== request.current) return;
        setWork(workBySlug(answer.drafts, answer.proposals));
        setStatus("ready");
      })
      .catch(() => { if (id === request.current) setStatus("error"); });
  }, []);
  useEffect(() => { load(); }, [load]);
  return { work, status, reload: load };
}

export const SubstanceEditorTab = memo(function SubstanceEditorTab({ initialSlug }: SubstanceEditorTabProps) {
  const { articles, articleHydration } = useDevMode();
  const session = useSession();
  const role = resolveSessionRole(session.data?.user ?? {});
  const canPublish = role === "admin";
  const corpus = articles as SubstanceArticle[];
  const articleWork = useArticleWork();

  const rows = useMemo<SubstanceRow[]>(() => corpus.flatMap((article) => {
    const slug = resolveEditorArticleSlug(article);
    if (!slug) return [];
    return [{
      slug,
      name: article.title || article.identification?.common_name || slug,
      reviewStatus: article.editorial_review?.status ?? REVIEW_FALLBACK,
      directUrlOnly: isDirectUrlOnlySubstance(article.priority),
      work: articleWork.work?.get(slug) ?? null,
    }];
  }), [corpus, articleWork.work]);

  const [selected, setSelected] = useState<string | null>(initialSlug ?? null);
  const [missingSlug, setMissingSlug] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<SortOrder>("alpha-asc");
  const [review, setReview] = useState<ReviewFilter>("any");
  const [view, setView] = useState<SubstanceView>(() =>
    corpus.some((article) => resolveEditorArticleSlug(article) === initialSlug && isDirectUrlOnlySubstance(article.priority)) ? "all" : "listed");

  const shown = useMemo(() => filterRows(rows, { query, view, review, order }), [rows, query, view, review, order]);
  const viewCounts = useMemo(() => countViews(rows, query, review), [rows, query, review]);
  const reviewCounts = useMemo(() => countReviews(rows, query, view), [rows, query, view]);
  const selectedRow = rows.find((row) => row.slug === selected) ?? null;

  useEffect(() => {
    if (!selected || selectedRow) return;
    setMissingSlug(selected);
    setSelected(null);
  }, [selected, selectedRow]);

  const [mode, setMode] = useState<ArticleSaveMode | null>(null);
  const saving = mode && selectedRow ? ARTICLE_SAVE_MODES[mode] : null;
  const [dirty, setDirty] = useState(false);
  const [operationLocked, setOperationLocked] = useState(false);
  const draftGuardRef = useRef<DraftNavigationGuard | null>(null);
  const saveDraft = async () => {
    if (!draftGuardRef.current?.save) throw new Error("The private draft is unavailable.");
    await draftGuardRef.current.save();
  };
  const dirtyGuard = useDirtyGuard(dirty, {
    title: "Keep your article edits?",
    description: operationLocked
      ? "Finish the pending operation before leaving this article."
      : saving?.leave ?? "Save a private draft or discard your unsaved edits.",
    onSave: operationLocked ? undefined : saveDraft,
    onDiscard: () => draftGuardRef.current?.discard(),
    canDiscard: !operationLocked,
    warnOnUnload: false,
  });
  useUnsavedWork({
    id: "articles",
    label: `Substances: ${selectedRow?.name ?? "article"}`,
    dirty,
    ...(operationLocked
      ? { kind: "discard-only" as const, because: "Finish the pending article operation before leaving." }
      : { kind: "save-unpublished" as const, saveDraft }),
    saveLabel: "Save draft",
    discard: () => draftGuardRef.current?.discard(),
  });

  const urlSlugRef = useRef(initialSlug ?? null);
  useEffect(() => {
    if (selected === urlSlugRef.current) return;
    urlSlugRef.current = selected;
    window.history.replaceState(window.history.state, "", viewToPath({ type: "dev", tab: "articles", slug: selected ?? undefined }));
  }, [selected]);

  const { failedSlugs, isArticleHydrated, requestArticle } = articleHydration;
  const ready = isArticleHydrated(selected);
  useEffect(() => { if (selected && selectedRow) requestArticle(selected); }, [requestArticle, selected, selectedRow]);
  const article = ready ? corpus.find((candidate) => resolveEditorArticleSlug(candidate) === selected) ?? null : null;

  const stacked = useMediaQuery("(width < 64rem)");
  const [cursor, setCursor] = useState<string | null>(null);
  const paneRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusArticle = () => {
    headingRef.current?.focus({ preventScroll: true });
    paneRef.current?.scrollIntoView({ block: "start" });
  };
  const deepLinked = useRef(!!initialSlug);
  useEffect(() => {
    if (!deepLinked.current || !article || !stacked) return;
    deepLinked.current = false;
    focusArticle();
  }, [article, stacked]);
  const backToList = () => {
    setCursor(selected);
    requestAnimationFrame(() => {
      const list = listRef.current?.querySelector<HTMLElement>('[role="listbox"]');
      const option = list?.querySelector<HTMLElement>('[aria-selected="true"]');
      const target = option ? list : searchRef.current;
      target?.focus({ preventScroll: true });
      (option ?? target)?.scrollIntoView({ block: "center" });
    });
  };
  const handleSelect = (slug: string) => {
    const open = () => {
      deepLinked.current = false;
      setMissingSlug(null);
      setCursor(slug);
      setSelected(slug);
      if (stacked) requestAnimationFrame(focusArticle);
    };
    if (slug === selected) open();
    else dirtyGuard.guard(open);
  };
  const closeArticle = () => dirtyGuard.guard(() => {
    backToList();
    setSelected(null);
  });

  useDevShortcuts([
    { keys: "/", label: "Find a substance" },
    ...(saving ? [{ keys: "Cmd+S", label: saving.shortcut }] : []),
  ]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTextEntryTarget(event.target)) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const header = selectedRow ? (
    <PaneHeader
      row={selectedRow}
      mode={mode}
      headingRef={headingRef}
      onClose={closeArticle}
      onBackToList={backToList}
    />
  ) : null;

  return (
    <div className="mx-auto w-full max-w-[100rem]">
      {dirtyGuard.dialog}
      <DevToolSection
        tool="articles"
        description={saving?.detail ?? (canPublish
          ? "Choose a substance to see how edits will be saved."
          : ARTICLE_SAVE_MODES.proposal.detail)}
      >
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(17rem,20rem)_minmax(0,1fr)] lg:items-start xl:gap-8">
          <section ref={listRef} aria-label="Articles" className="scroll-mt-24 lg:[@media(min-height:46rem)]:sticky lg:top-24">
            <SubstanceListColumn
              rows={shown}
              total={rows.length}
              viewCounts={viewCounts}
              reviewCounts={reviewCounts}
              workKnown={!!articleWork.work}
              workStatus={articleWork.status}
              onRetryWork={articleWork.reload}
              view={view}
              onViewChange={setView}
              review={review}
              onReviewChange={setReview}
              order={order}
              onOrderChange={setOrder}
              query={query}
              onQueryChange={setQuery}
              searchRef={searchRef}
              selected={selected}
              stacked={stacked}
              cursor={cursor}
              onBrowse={setCursor}
              selectedName={selectedRow?.name ?? null}
              selectedShown={!!selected && shown.some((row) => row.slug === selected)}
              dirty={dirty}
              onSelect={handleSelect}
              missingSlug={missingSlug}
              onDismissMissing={() => setMissingSlug(null)}
            />
          </section>

          <section
            ref={paneRef}
            aria-label={selectedRow ? `Article: ${selectedRow.name}` : "Article"}
            className={cn("min-w-0 scroll-mt-24 [@media(max-height:24rem)]:scroll-mt-12", !selected && "hidden lg:block")}
          >
            {article && selected ? (
              <EditorPanel className="overflow-visible" data-testid="substance-editor-pane">
                {header}
                <ArticleContextBridge
                  key={selected}
                  slug={selected}
                  article={article}
                  workbench
                  chrome="dock"
                  onSaveModeChange={setMode}
                  workbenchRole={role}
                  workbenchEmail={session.data?.user?.email ?? null}
                  onDirtyChange={setDirty}
                  draftGuardRef={draftGuardRef}
                  onOperationLockChange={setOperationLocked}
                  onWorkChange={articleWork.reload}
                >
                  <ArticleLayout article={article} />
                </ArticleContextBridge>
              </EditorPanel>
            ) : selected && selectedRow && failedSlugs.has(selected) ? (
              <EditorPanel className="overflow-visible">
                {header}
                <div className="px-4 py-5 sm:px-5">
                  <LoadErrorState
                    what="this article"
                    message="The full article could not be loaded."
                    onRetry={() => requestArticle(selected)}
                    secondary={<a href={`/sign-in?callbackUrl=${encodeURIComponent(`/dev/articles/${selected}`)}`} target="_blank" rel="noreferrer" className="theme-accent-underline text-sm text-dose-accent-strong underline-offset-4 hover:underline">If your session ended, sign in again in a new tab</a>}
                  />
                </div>
              </EditorPanel>
            ) : selected && selectedRow ? (
              <EditorPanel className="overflow-visible" aria-busy="true">
                {header}
                <div className="space-y-3 px-4 py-5 sm:px-5">
                  <p role="status" className="theme-text-muted text-sm">Loading the article</p>
                  <RowSkeletons rows={4} label="the article" />
                </div>
              </EditorPanel>
            ) : (
              <IdlePane canPublish={canPublish} />
            )}
          </section>
        </div>
      </DevToolSection>
    </div>
  );
});

function PaneHeader({ row, mode, headingRef, onClose, onBackToList }: {
  row: SubstanceRow;
  mode: ArticleSaveMode | null;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
  onBackToList: () => void;
}) {
  const status = REVIEW_STATUS_META[row.reviewStatus] ?? REVIEW_STATUS_META.needed;
  const liveHref = `/${row.slug}`;
  return (
    <header className="theme-portal-rule relative space-y-2 border-b px-4 py-3.5 sm:px-5">
      <Button
        type="button"
        variant="iconGhost"
        size="icon"
        className={cn("absolute right-2 top-2 sm:right-3", TOUCH_ICON)}
        onClick={onClose}
        aria-label="Close the article"
        title="Close the article"
      >
        <Icon icon="lucide:x" size={18} />
      </Button>
      <div className="pr-12 lg:hidden">
        <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={onBackToList}>
          <Icon icon="lucide:arrow-left" size={14} />
          Back to list
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2 pr-12">
        <h3
          ref={headingRef}
          tabIndex={-1}
          aria-label={`Editing ${row.name}`}
          className="theme-accent-heading theme-focus-ring min-w-0 break-words text-xl font-semibold leading-tight"
        >
          {row.name}
        </h3>
        {mode ? <EditorStatusPill tone={ARTICLE_SAVE_MODES[mode].tone} icon={ARTICLE_SAVE_MODES[mode].icon}>
          {ARTICLE_SAVE_MODES[mode].label}
        </EditorStatusPill> : null}
      </div>
      {mode === "live" ? <p className="theme-text-secondary text-sm">{ARTICLE_SAVE_MODES.live.detail}</p> : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
        <EditorStatusPill tone={status.tone} inline>{status.label}</EditorStatusPill>
        {row.directUrlOnly ? (
          <span className="theme-text-muted flex items-center gap-1 text-xs">
            <Icon icon="lucide:eye-off" size={13} aria-hidden />
            Readers reach it only by its address
          </span>
        ) : null}
        <a
          href={liveHref}
          target="_blank"
          rel="noreferrer"
          className="theme-focus-ring theme-accent-underline inline-flex min-h-11 items-center gap-1.5 rounded-control font-medium text-dose-accent-strong underline-offset-4 hover:underline sm:min-h-0"
        >
          View live
          <span className="sr-only">{`: ${liveHref}, opens in a new tab`}</span>
          <Icon icon="lucide:arrow-up-right" size={14} />
        </a>
        <span aria-hidden className="theme-text-faint break-all font-mono text-xs">{liveHref}</span>
      </div>
    </header>
  );
}

function IdlePane({ canPublish }: { canPublish: boolean }) {
  return (
    <EditorPanel variant="subtle" className="space-y-3 px-5 py-6">
      <p className="theme-text-primary flex items-center gap-2 text-base font-semibold">
        <Icon icon="lucide:file-pen-line" size={18} className="theme-icon-accent shrink-0" />
        Pick a substance to edit
      </p>
      <p className="theme-text-muted max-w-[62ch] text-sm">
        Its article opens here as readers see it. Click a value to change it in place, or use Edit a section for a whole
        section such as doses, durations or interactions.{" "}
        {canPublish ? "Check for Editing live or Private draft beside the article name before you start." : null}
      </p>
    </EditorPanel>
  );
}
