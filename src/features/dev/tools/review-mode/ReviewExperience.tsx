"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";

import { useEditorRead } from "@/hooks/useEditorRead";

import { Icon } from "@/components/common/Icon";
import { StateCard } from "@/components/common/StateCard";
import { Button } from "@/components/ui/button";
import { TOUCH_PILL } from "@/components/ui/touchTargets";
import { useLightweightData } from "@/data/LightweightDataProvider";
import { moleculeOverrideImageUrl } from "@/data/mappings/moleculeOverrideUrl";
import { ConfirmDialog, EditorField, EditorStatusPill, Notice, useDirtyGuard, useWriteFreeze } from "@/features/dev/components";
import { RelativeDay } from "@/features/dev/tools/home/homeParts";
import { Input } from "@/components/ui/input";
import type { DraftNavigationGuard } from "@/features/contextual-editing/context";
import { canApprove, canDraft, resolveSessionRole, roleMeetsFloor } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";
import type { ReviewFlag, SubstanceArticle } from "@/schema";
import { useDevMode } from "../../context/DevModeContext";
import type { SubstanceEditorTabProps } from "../substance-editor/types";
import { applyReviewArticleOverlay } from "./reviewArticleOverlay";
import { ReviewArticleView } from "./ReviewArticleView";
import { ReviewBatchSignOff } from "./ReviewBatchSignOff";
import { ReviewChangesSinceReview, type ComparisonControl } from "./ReviewChangesSinceReview";
import { Kbd, MarkReviewedControl } from "./ReviewBarChrome";
import { ReviewClassCelebration } from "./ReviewClassCelebration";
import { ReviewCommandBar } from "./ReviewCommandBar";
import { ReviewDock } from "./ReviewDock";
import {
  batchSignOffCandidates,
  describeReviewRole,
  describeStatusChange,
  offerBatchSignOff,
  reviewAction,
  type RecommendationState,
} from "./reviewDockModel";
import { isEmptyNotesDraft, NOTES_PANEL_ID, ReviewNotesPanel, type NotesDraft } from "./ReviewNotesPanel";
import { resolveOverriddenEditorialReview, signOffCredit } from "./reviewQueue";
import { STATUS_DOT } from "./ReviewSubstancePicker";
import { useReviewQueue } from "./useReviewQueue";
import { usePublishedRevisions } from "./useReviewRevisions";
import { useReviewNavigation, useReviewSettings } from "./useReviewSettings";
import {
  hasSignOff,
  useReviewBatchSignOff,
  useReviewOverlays,
  useReviewStatusWrites,
} from "./useReviewWrites";

function isWidgetTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('[role="menu"], [role="menubar"], [role="listbox"], [role="dialog"], [role="alertdialog"]') !== null
  );
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

type ReviewExperienceProps = Pick<SubstanceEditorTabProps, "initialSlug">;

export const ReviewExperience = memo(function ReviewExperience({
  initialSlug,
}: ReviewExperienceProps) {
  const {
    articles,
    articleHydration,
    articlesRefreshConflict,
  } = useDevMode();
  const router = useRouter();

  const { hydratedSlugs, failedSlugs, isArticleHydrated, requestArticle } = articleHydration;
  const { layout } = useLightweightData();
  const typedArticles = articles as SubstanceArticle[];

  const session = useSession();
  const canEditArticle =
    session.status === "authenticated" &&
    canDraft(resolveSessionRole({ role: session.data?.user?.role }));
  const canSignOff =
    session.status === "authenticated" &&
    canApprove(resolveSessionRole({ role: session.data?.user?.role }));
  const canRecommend =
    !canSignOff &&
    session.status === "authenticated" &&
    roleMeetsFloor(resolveSessionRole({ role: session.data?.user?.role }), "editor");

  const settings = useReviewSettings({ initialSlug });
  const {
    settings: { viewMode, inlineEdit, articleLinks },
    currentSlug,
    currentSlugRef,
    viewModeRef,
    updateSettings,
  } = settings;

  const overlays = useReviewOverlays();
  const [flagOverrides, setFlagOverrides] = useState<Record<string, ReviewFlag[]>>({});
  const revisions = usePublishedRevisions();
  const queueState = useReviewQueue({
    typedArticles,
    layout,
    overrides: overlays.overrides,
    flagOverrides,
    publishedRevisions: revisions.revisions,
    settings,
  });
  const {
    queue,
    flagFilteredQueue,
    visibleQueue,
    queueGroups,
    position,
    current,
    article,
    reviewedCount,
    allReviewed,
  } = queueState;

  useEffect(() => {
    requestArticle(currentSlug);
  }, [currentSlug, requestArticle]);

  useEffect(() => {
    if (!current || !isArticleHydrated(current.slug)) return;
    for (const index of [position - 1, position + 1, position + 2]) {
      requestArticle(visibleQueue[index]?.slug);
    }
  }, [current, hydratedSlugs, isArticleHydrated, position, requestArticle, visibleQueue]);

  const currentArticleHydrated = current ? isArticleHydrated(current.slug) : false;
  const currentArticleFailed =
    current !== null && !currentArticleHydrated && failedSlugs.has(current.slug);
  const retryCurrentArticle = useCallback(() => {
    requestArticle(currentSlugRef.current);
  }, [currentSlugRef, requestArticle]);
  const [drawFailedSlug, setDrawFailedSlug] = useState<string | null>(null);
  const currentDrawFailed = current !== null && drawFailedSlug === current.slug;
  const currentReadable = currentArticleHydrated && !currentDrawFailed;
  const reportDrawFailed = useCallback((failed: boolean) => {
    setDrawFailedSlug(failed ? currentSlugRef.current : null);
  }, [currentSlugRef]);

  const [moleculePanelOpen, setMoleculePanelOpen] = useState(false);
  const [citationPanelOpen, setCitationPanelOpen] = useState(false);
  const [notesMode, setNotesMode] = useState<"list" | "add" | null>(null);
  const notesPanelOpen = notesMode !== null;
  const [helpOpen, setHelpOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, NotesDraft>>({});
  const notesButtonRef = useRef<HTMLButtonElement | null>(null);

  const currentOverride = current ? overlays.overrides[current.slug] : undefined;
  const articleForView = useMemo(
    () => article
      ? applyReviewArticleOverlay(article, {
          editorialReview: resolveOverriddenEditorialReview(article, currentOverride),
        })
      : article,
    [article, currentOverride],
  );

  const moleculeMeta = useEditorRead(
    "moleculeOverrides:getMetadataBySlug",
    current ? { slug: current.slug } : "skip",
    "document",
  );
  const moleculeOverrideUrl =
    current && moleculeMeta ? moleculeOverrideImageUrl(current.slug, moleculeMeta.updatedAt) : null;

  const decisionKey = JSON.stringify([current?.slug, current?.status, current?.reviewedRevision, current?.publishedRevision]);
  const comparisonRef = useRef<ComparisonControl>(null);
  const [prompt, setPrompt] = useState<{ key: string; type: "hold" | "recommend" } | null>(null);
  const decision = prompt?.key === decisionKey ? prompt.type : null;
  useLayoutEffect(() => {
    setPrompt(null);
  }, [decisionKey]);

  const status = useReviewStatusWrites({
    current,
    typedArticles,
    queueGroups,
    reviewedCount,
    setOverrides: overlays.setOverrides,
    canSignOff,
    canRecommend,
    currentHydrated: currentReadable && !articlesRefreshConflict,
    queue,
  });
  const batch = useReviewBatchSignOff({ typedArticles, setOverrides: overlays.setOverrides, canSignOff });
  const batchCandidates = useMemo(
    () => canSignOff && revisions.state === "ready" ? batchSignOffCandidates(flagFilteredQueue) : [],
    [canSignOff, flagFilteredQueue, revisions.state],
  );
  const batchFiltered = flagFilteredQueue.length < queue.length;
  const { lastTick, lastRecommended, milestone, celebration, toggleReviewed, toggleHold, undoLastTick, canUndo, isTicking } =
    status;
  const { frozen } = useWriteFreeze();

  const recommendNoteRef = useRef<HTMLInputElement | null>(null);
  const { currentRecommendation, recommendReviewed } = status;
  const signed = current && hasSignOff(current.status);
  const isHeld = current?.status === "in_progress";
  const canHold = currentArticleHydrated && !articlesRefreshConflict && !isTicking && (canSignOff || canRecommend);
  const holdLabel = isHeld ? "Release hold" : signed ? "Hold and remove sign-off" : "Hold";
  const recommendationState: RecommendationState = canRecommend && current?.publishedRevision && current.status !== "completed"
    ? currentRecommendation ? currentRecommendation.stale ? "stale" : "pending" : "none"
    : null;
  const action = reviewAction({
    status: current?.status,
    canSignOff,
    recommendation: recommendationState,
    available: Boolean(current?.publishedRevision && status.currentHydrated),
    saving: isTicking,
  });
  const pressReviewed = useCallback(() => {
    if (action.disabled) return;
    if (action.kind === "recommend") setPrompt({ key: decisionKey, type: "recommend" });
    else toggleReviewed();
  }, [action.disabled, action.kind, decisionKey, toggleReviewed]);
  const canViewChanges = Boolean(current?.status === "stale" && current.reviewedRevision && current.publishedRevision);
  const viewChanges = useCallback(() => {
    comparisonRef.current?.show();
  }, []);
  const requestHold = useCallback(() => {
    if (!canHold) return;
    if (signed) setPrompt({ key: decisionKey, type: "hold" });
    else toggleHold();
  }, [canHold, decisionKey, signed, toggleHold]);

  const [articleDirty, setArticleDirty] = useState(false);
  const [operationLocked, setOperationLocked] = useState(false);
  const articleDraftGuard = useRef<DraftNavigationGuard | null>(null);
  const articleNavigation = useDirtyGuard(articleDirty, {
    title: "Keep your article edits?",
    description: "Save a private draft, discard local edits, or stay with this article.",
    onSave: operationLocked ? undefined : async () => {
      if (!articleDraftGuard.current?.save) throw new Error("The article draft is unavailable.");
      await articleDraftGuard.current.save();
    },
    onDiscard: () => articleDraftGuard.current?.discard(),
    canDiscard: !operationLocked,
  });
  const { navigateTo, goNext, goPrev, canGoPrev, canGoNext } = useReviewNavigation({
    settings,
    visibleQueue,
    position,
    formDirty: articleDirty,
    clearTickError: status.clearTickError,
    guardNavigation: articleNavigation.guard,
  });

  const nextWaiting = useMemo(() => {
    if (visibleQueue.length === 0) return null;
    for (let step = 1; step < visibleQueue.length; step += 1) {
      const entry = visibleQueue[(Math.max(position, 0) + step) % visibleQueue.length];
      if (entry.status !== "completed") return entry;
    }
    return null;
  }, [position, visibleQueue]);
  const goNextWaiting = useCallback(() => {
    if (nextWaiting) navigateTo(nextWaiting.slug);
  }, [navigateTo, nextWaiting]);

  const leaveWorkbench = useCallback((event: MouseEvent<HTMLAnchorElement>) => {
    if (!articleDirty || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    articleNavigation.guard(() => router.push("/dev"));
  }, [articleDirty, articleNavigation, router]);

  const toggleMoleculePanel = useCallback(() => {
    if (!currentSlugRef.current) return;
    setMoleculePanelOpen((open) => !open);
  }, [currentSlugRef]);

  const toggleNotesPanel = useCallback(() => {
    if (!currentSlugRef.current) return;
    setNotesMode((mode) => mode ? null : "list");
  }, [currentSlugRef]);
  const closeNotesPanel = useCallback(() => {
    setNotesMode(null);
    window.requestAnimationFrame(() => notesButtonRef.current?.focus({ preventScroll: true }));
  }, []);
  const recordNoteDraft = useCallback((slug: string, draft: NotesDraft) => {
    setNoteDrafts((previous) => {
      if (isEmptyNotesDraft(draft)) {
        if (!(slug in previous)) return previous;
        const next = { ...previous };
        delete next[slug];
        return next;
      }
      return { ...previous, [slug]: draft };
    });
  }, []);

  const recordFlags = useCallback((slug: string, flags: ReviewFlag[]) => {
    setFlagOverrides((previous) => ({ ...previous, [slug]: flags }));
  }, []);

  const toggleCitationPanel = useCallback(() => {
    if (!currentSlugRef.current) return;
    if (!citationPanelOpen) updateSettings({ inlineEdit: true });
    setCitationPanelOpen((open) => !open);
  }, [currentSlugRef, citationPanelOpen, updateSettings]);

  const toggleInlineEdit = useCallback(() => {
    if (viewModeRef.current !== "webpage" || !canEditArticle) return;
    updateSettings({ inlineEdit: !inlineEdit });
  }, [canEditArticle, inlineEdit, updateSettings, viewModeRef]);

  const blockArticleLinks = useCallback((event: React.MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const anchor = event.target.closest("a[href]");
    if (!anchor || anchor.getAttribute("href")?.startsWith("#")) return;
    event.preventDefault();
    event.stopPropagation();
  }, []);

  useEffect(() => {
    setMoleculePanelOpen(false);
    setCitationPanelOpen(false);
    setNotesMode(null);
  }, [currentSlug]);

  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || decision || (event.repeat && /^[rhu]$/i.test(event.key))) return;
      if (isTypingTarget(event.target) || isWidgetTarget(event.target)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (key === "ArrowLeft" || key === "k") {
        event.preventDefault();
        goPrev();
      } else if (key === "ArrowRight" || key === "j") {
        event.preventDefault();
        goNext();
      } else if (key === "r") {
        event.preventDefault();
        pressReviewed();
      } else if (key === "u") {
        event.preventDefault();
        undoLastTick();
      } else if (key === "h") {
        event.preventDefault();
        requestHold();
      } else if (key === "m") {
        event.preventDefault();
        toggleMoleculePanel();
      } else if (key === "c") {
        event.preventDefault();
        toggleCitationPanel();
      } else if (key === "f") {
        event.preventDefault();
        toggleNotesPanel();
      } else if (key === "e") {
        event.preventDefault();
        toggleInlineEdit();
      } else if (key === "n") {
        event.preventDefault();
        goNextWaiting();
      } else if (key === "/") {
        event.preventDefault();
        setPickerOpen(true);
      } else if (key === "?") {
        event.preventDefault();
        setHelpOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    goNext,
    goNextWaiting,
    goPrev,
    pressReviewed,
    toggleCitationPanel,
    requestHold,
    decision,
    toggleInlineEdit,
    toggleMoleculePanel,
    toggleNotesPanel,
    undoLastTick,
  ]);

  if (queue.length === 0) {
    return (
      <main className="theme-page-shell flex min-h-screen items-center justify-center p-6">
        <StateCard
          className="max-w-lg"
          icon="lucide:list-checks"
          title="Nothing to review yet"
          description="No public articles are available to review yet. Articles join the queue as soon as they are published."
          actions={(
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild variant="outline" className={TOUCH_PILL}>
                <Link href="/dev/articles">Open Substances</Link>
              </Button>
              <Button asChild variant="ghost" className={TOUCH_PILL}>
                <Link href="/dev">Back to the editor</Link>
              </Button>
            </div>
          )}
        />
      </main>
    );
  }

  if (!current && !currentSlug) {
    return <main className="theme-page-shell min-h-screen" aria-busy="true" />;
  }

  const dot = current ? STATUS_DOT[current.status] : null;
  const credit = current && (current.status === "completed" || current.status === "unverified") ? signOffCredit(current) : null;
  const flagCount = (current ? flagOverrides[current.slug] ?? article?.editorial_review?.flags ?? [] : []).length;
  const missingRevision = revisions.state === "ready" && queueState.missingRevisions;
  const revisionNotice = revisions.state === "checking" ? (
    <Notice tone="loading" placement="inline" message="Checking published revisions…" />
  ) : revisions.state === "failed" || missingRevision ? (
    <Notice
      tone="danger"
      placement="inline"
      message={revisions.state === "failed"
        ? "Could not check published revisions. Sign-offs are unverified."
        : "Some published revisions are missing. Only verified reviews count."}
      actions={<Button variant="outline" size="sm" onClick={revisions.retry}>Retry revisions</Button>}
    />
  ) : null;
  const tickReason = !current ? null
    : currentDrawFailed ? "This article could not be drawn. Open it in the Substances editor."
    : currentArticleFailed ? "Load the article before reviewing it."
    : !currentArticleHydrated ? "Waiting for the article to load."
    : articlesRefreshConflict ? "Reload the current article before reviewing it."
    : !current.publishedRevision ? null
    : current.status === "unverified" ? "The earlier sign-off has no recorded version. Review the full article."
    : current.status === "stale" && action.kind === "sign" ? "Changed since its last sign-off. Confirming signs off the current version; viewing the changes is optional."
    : describeReviewRole(recommendationState, currentRecommendation?.recommendation.recommended_by, session.data?.user?.email);
  const roleLine = tickReason || (isHeld && flagCount === 0) ? (
    <>
      {tickReason}
      {isHeld && flagCount === 0 ? " Add a flag under Notes to explain the hold." : null}
      {recommendationState === "pending" ? (
        <>
          {" "}
          <Link href="/dev/queue#recommendations" className="text-dose-accent-strong theme-accent-underline underline-offset-4 hover:underline">
            Open Change Review
          </Link>
        </>
      ) : null}
    </>
  ) : null;

  const tickResultTitle = lastTick && lastTick.status === "completed"
    ? celebration && celebration.level === "section"
      ? `${celebration.groupLabel ? `${celebration.groupLabel}, ${celebration.label}` : celebration.label} complete, all ${celebration.total.toLocaleString()} reviewed`
      : celebration && celebration.level === "group"
        ? `${celebration.label} complete: every article in the class is reviewed`
        : milestone !== null
          ? `${milestone.toLocaleString()} reviewed. Keep rolling.`
          : undefined
    : undefined;
  const result = status.tickError ? (
    <Notice
      tone={status.tickRefusal === "frozen" ? "warning" : "danger"}
      message={status.tickError}
      className="text-sm"
      dismiss={status.clearTickError}
      actions={status.tickRefusal === "expired" ? (
        <Button asChild variant="outline" size="sm">
          <a href={`/sign-in?callbackUrl=${encodeURIComponent(current ? `/review/${current.slug}` : "/review")}`} target="_blank" rel="noopener noreferrer">
            Sign in in a new tab
          </a>
        </Button>
      ) : undefined}
    />
  ) : lastTick ? (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      <EditorStatusPill inline tone="success" icon={lastTick.status === "completed" ? "lucide:badge-check" : lastTick.status === "in_progress" ? "lucide:hand" : "lucide:rotate-ccw"} className="max-w-full whitespace-normal text-left">
        <span className="min-w-0">
          {tickResultTitle ? <span className="font-semibold">{tickResultTitle}. </span> : null}
          {describeStatusChange(lastTick.status, lastTick.name)}
        </span>
      </EditorStatusPill>
      {canUndo ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={undoLastTick}
          disabled={isTicking}
          aria-keyshortcuts={isTicking ? undefined : "u"}
          title={hasSignOff(lastTick.previous) ? "Sign the previous revision again under your name" : undefined}
          className="gap-2"
        >
          Undo
          {!isTicking ? <Kbd>U</Kbd> : null}
        </Button>
      ) : null}
      {lastTick.status === "completed" && nextWaiting && lastTick.slug === current?.slug ? (
        <Button type="button" variant="link" size="quiet" className="h-auto gap-2 p-0" onClick={goNextWaiting} aria-keyshortcuts="n">
          <span className="max-sm:hidden">Next waiting:</span><span className="sm:hidden">Next:</span> {nextWaiting.name}
          <Kbd>N</Kbd>
        </Button>
      ) : null}
    </div>
  ) : lastRecommended ? (
    <Notice
      placement="inline"
      tone="success"
      icon="lucide:send"
      message={`Recommended ${lastRecommended} as reviewed. An admin approves it in Change Review.`}
      className="text-sm"
      autoClearMs={null}
    />
  ) : null;

  const actions = current ? (
    <>
      <Button
        type="button"
        variant={isHeld ? "iconWarning" : "outline"}
        className={cn("gap-2 max-sm:px-3", TOUCH_PILL)}
        onClick={requestHold}
        disabled={!canHold}
        aria-pressed={isHeld}
        aria-label={holdLabel}
        aria-keyshortcuts={canHold ? "h" : undefined}
        aria-haspopup={signed ? "dialog" : undefined}
        title={canHold ? `${holdLabel} (H)` : undefined}
      >
        <Icon icon="lucide:hand" size={15} />
        {signed ? "Hold…" : "Hold"}
        {canHold ? <Kbd className="max-sm:hidden">H</Kbd> : null}
      </Button>
      <Button
        ref={notesButtonRef}
        type="button"
        variant={notesPanelOpen ? "pillActive" : "outline"}
        className={cn("gap-2 max-sm:px-3", TOUCH_PILL)}
        onClick={toggleNotesPanel}
        aria-expanded={notesPanelOpen}
        aria-controls={NOTES_PANEL_ID}
        aria-keyshortcuts="f"
      >
        <Icon icon="lucide:notebook-pen" size={15} />
        <span className="max-sm:sr-only">Notes and flags</span>
        {flagCount > 0 ? (
          <span className="theme-review-count rounded-chip px-1.5 text-xs tabular-nums">
            <span className="sr-only">, </span>{flagCount}<span className="sr-only"> {flagCount === 1 ? "flag" : "flags"}</span>
          </span>
        ) : null}
        {noteDrafts[current.slug] && !notesPanelOpen ? (
          <>
            <span aria-hidden className="theme-dev-unsaved-dot size-1.5 rounded-full" />
            <span className="sr-only">, a note not added yet</span>
          </>
        ) : null}
        <Kbd className="max-sm:hidden">F</Kbd>
      </Button>
      {canViewChanges ? (
        <Button
          type="button"
          variant="outline"
          className={cn("gap-2 max-sm:px-3", TOUCH_PILL)}
          onClick={viewChanges}
          aria-controls="review-changes-since-review"
        >
          <Icon icon="lucide:git-compare" size={15} />
          <span className="max-sm:sr-only">View changes</span>
        </Button>
      ) : null}
      <MarkReviewedControl
        action={action}
        justTicked={lastTick?.status === "completed" && lastTick.slug === current.slug}
        toggleReviewed={pressReviewed}
      />
    </>
  ) : null;

  return (
    <main className="theme-page-shell flex min-h-screen flex-col">
      <p aria-live="polite" className="sr-only">
        {current
          ? `${current.name}, ${dot?.label ?? ""}. ${reviewedCount} of ${queue.length} reviewed.`
          : ""}
      </p>

      <ReviewCommandBar
        settings={settings}
        queue={queueState}
        status={status}
        hints={{
          R: action.disabled ? undefined : action.label,
          H: canHold ? holdLabel : undefined,
          U: canUndo && !isTicking ? `Undo the last status change for ${lastTick?.name}` : undefined,
        }}
        navigateTo={navigateTo}
        goPrev={goPrev}
        goNext={goNext}
        canGoPrev={canGoPrev}
        canGoNext={canGoNext}
        moleculePanelOpen={moleculePanelOpen}
        citationPanelOpen={citationPanelOpen}
        toggleMoleculePanel={toggleMoleculePanel}
        toggleCitationPanel={toggleCitationPanel}
        toggleInlineEdit={toggleInlineEdit}
        canEditArticle={canEditArticle}
        helpOpen={helpOpen}
        setHelpOpen={setHelpOpen}
        pickerOpen={pickerOpen}
        setPickerOpen={setPickerOpen}
        onLeave={leaveWorkbench}
      />

      {articleNavigation.dialog}
      <ConfirmDialog
        onClose={() => setPrompt(null)}
        request={current && decision === "hold" && signed && canHold ? {
          title: `Put ${current.name} on hold?`,
          description: "This removes the public review sign-off. Only an admin can sign off again. To record a concern and keep the sign-off, add a flag instead.",
          body: (
            <Button variant="outline" onClick={() => {
              setPrompt(null);
              setNotesMode("add");
            }}>
              Add flag
            </Button>
          ),
          destructive: true,
          confirmLabel: "Remove sign-off and hold",
          onConfirm: () => toggleHold(true),
        } : current && decision === "recommend" && action.kind === "recommend" ? {
          title: `Recommend ${current.name} as reviewed?`,
          description: "An admin approves recommendations in Change Review. Yours covers this version. If the article is published again first, it needs another review.",
          body: (
            <EditorField label="Note for the admin (optional)" htmlFor="review-recommendation-note" description="What you checked, or anything the admin should look at first.">
              <Input id="review-recommendation-note" ref={recommendNoteRef} maxLength={1000} autoComplete="off" className="text-[16px] md:text-sm" />
            </EditorField>
          ),
          confirmLabel: "Recommend reviewed",
          onConfirm: () => recommendReviewed(recommendNoteRef.current?.value ?? ""),
        } : null}
      />
      <div className="flex-1">
        <ReviewBatchSignOff
          candidates={batchCandidates}
          offer={offerBatchSignOff({ canSignOff, candidates: batchCandidates.length, visible: flagFilteredQueue.length, total: queue.length })}
          filtered={batchFiltered}
          frozen={frozen}
          batch={batch}
        />
        {current?.status === "stale" && current.reviewedRevision && current.publishedRevision ? (
          <div className="mx-auto w-full max-w-[1500px] px-4 pt-4 sm:px-6">
            <ReviewChangesSinceReview
              key={decisionKey}
              ref={comparisonRef}
              slug={current.slug}
              name={current.name}
              reviewedRevision={current.reviewedRevision}
              reviewedBy={current.reviewedBy}
              reviewedAt={current.reviewedAt}
              recommendedBy={current.recommendedBy}
              publishedRevision={current.publishedRevision}
            />
          </div>
        ) : null}
        <ReviewArticleView
          allReviewed={allReviewed}
          total={queue.length}
          showAll={() => updateSettings({ unreviewedOnly: false })}
          current={current}
          articleForView={currentArticleHydrated ? articleForView : null}
          articleHydrating={current !== null && !currentArticleHydrated && !currentArticleFailed}
          articleFailed={currentArticleFailed}
          retryArticle={retryCurrentArticle}
          goNext={canGoNext ? goNext : undefined}
          onDrawFailedChange={reportDrawFailed}
          moleculeOverrideUrl={moleculeOverrideUrl}
          moleculePanelOpen={moleculePanelOpen}
          closeMoleculePanel={() => setMoleculePanelOpen(false)}
          citationPanelOpen={citationPanelOpen}
          closeCitationPanel={() => setCitationPanelOpen(false)}
          viewMode={viewMode}
          articleLinks={articleLinks}
          blockArticleLinks={blockArticleLinks}
          articlesRefreshConflict={articlesRefreshConflict !== null}
          inlineEdit={inlineEdit}
          workbenchRole={resolveSessionRole(session.data?.user ?? {})}
          workbenchEmail={session.data?.user?.email ?? null}
          onDirtyChange={setArticleDirty}
          draftGuardRef={articleDraftGuard}
          onOperationLockChange={setOperationLocked}
        />
      </div>

      <ReviewDock
        state={current?.status ?? null}
        credit={credit ? (
          <span className={cn("theme-text-secondary", result ? "max-sm:hidden" : undefined)}>
            <span data-testid="review-signoff-credit">{current?.status === "unverified" ? "Past sign-off. " : null}{credit}.</span>
            {current?.reviewedAt ? <span className="theme-text-muted"> <RelativeDay iso={current.reviewedAt} prefix="Signed off" />.</span> : null}
          </span>
        ) : null}
        roleLine={roleLine}
        reviewed={reviewedCount}
        total={queue.length}
        result={<>{revisionNotice}{result}</>}
        frozen={frozen && !status.tickError}
        notes={notesPanelOpen && current ? (
          <ReviewNotesPanel
            key={current.slug}
            slug={current.slug}
            name={current.name}
            flags={flagOverrides[current.slug] ?? article?.editorial_review?.flags ?? []}
            onFlagsChange={recordFlags}
            onClose={closeNotesPanel}
            startAdding={notesMode === "add"}
            draft={noteDrafts[current.slug]}
            onDraftChange={recordNoteDraft}
          />
        ) : null}
        actions={actions}
      />

      {celebration?.level === "group" ? (
        <ReviewClassCelebration
          key={celebration.id}
          label={celebration.label}
          total={celebration.total}
          iconKey={celebration.iconKey}
          showCard={!allReviewed}
          onDismiss={status.dismissCelebration}
        />
      ) : null}
    </main>
  );
});
