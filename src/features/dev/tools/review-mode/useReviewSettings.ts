"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";

import type { ReviewQueueEntry } from "./reviewQueue";
import {
  loadReviewSettings,
  normalizeReviewView,
  REVIEW_SETTINGS_DEFAULTS,
  saveReviewSettings,
  type ReviewSettings,
  type ReviewViewMode,
} from "./reviewSettings";
import {
  buildReviewHistoryState,
  buildReviewUrl,
  parseReviewLocation,
  resolveInitialView,
  resolveSeedLocation,
  resolveTraversedLocation,
} from "./reviewUrl";

export interface ReviewSettingsState {
  settings: ReviewSettings;
  setSettings: Dispatch<SetStateAction<ReviewSettings>>;
  settingsRestored: boolean;
  updateSettings: (patch: Partial<ReviewSettings>) => void;
  effectiveFlagLabels: string[];
  effectiveFlagSeverity: ReviewSettings["flagSeverity"];
  effectiveFlagGroupBy: ReviewSettings["flagGroupBy"];
  currentSlug: string | null;
  setCurrentSlug: Dispatch<SetStateAction<string | null>>;
  currentSlugRef: MutableRefObject<string | null>;
  viewModeRef: MutableRefObject<ReviewViewMode>;
  entryIndexRef: MutableRefObject<number>;
  pushLocation: (
    slug: string,
    view: ReviewViewMode,
    options?: { replace?: boolean },
  ) => void;
  changeViewMode: (view: ReviewViewMode) => void;
}

export function useReviewSettings({
  initialSlug,
}: {
  initialSlug?: string;
}): ReviewSettingsState {
  const [settings, setSettings] = useState(REVIEW_SETTINGS_DEFAULTS);
  const [settingsRestored, setSettingsRestored] = useState(false);
  const [currentSlug, setCurrentSlug] = useState<string | null>(
    initialSlug ?? null,
  );
  const { viewMode, flagLabels, flagSeverity, flagGroupBy } = settings;
  const effectiveFlagLabels = flagLabels;
  const effectiveFlagSeverity = flagSeverity;
  const effectiveFlagGroupBy = flagGroupBy;
  useEffect(() => {
    const stored = loadReviewSettings();
    const fromUrl = parseReviewLocation(window.location.href);
    const initial = normalizeReviewView(resolveInitialView(fromUrl.view, stored.viewMode));
    if (fromUrl.view) {
      const url = new URL(window.location.href);
      url.searchParams.delete("view");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    setSettings({
      ...stored,
      viewMode: initial.viewMode,
      inlineEdit: stored.inlineEdit || initial.inlineEdit,
      flagLabels: fromUrl.flagLabels ?? stored.flagLabels,
      flagSeverity: fromUrl.flagSeverity ?? stored.flagSeverity,
      flagGroupBy: fromUrl.flagGroupBy ?? stored.flagGroupBy,
      changedSinceReview: fromUrl.changedSinceReview ?? stored.changedSinceReview,
    });
    if (fromUrl.slug) setCurrentSlug(fromUrl.slug);
    setSettingsRestored(true);
  }, []);
  const updateSettings = useCallback(
    (patch: Partial<typeof REVIEW_SETTINGS_DEFAULTS>) => {
      setSettings((previous) => {
        const next = { ...previous, ...patch };
        saveReviewSettings(next);
        const location = parseReviewLocation(window.location.href);
        window.history.replaceState(window.history.state, "", buildReviewUrl({ slug: location.slug, flagLabels: next.flagLabels, flagSeverity: next.flagSeverity, flagGroupBy: next.flagGroupBy }));
        return next;
      });
    },
    [],
  );

  const currentSlugRef = useRef<string | null>(currentSlug);
  currentSlugRef.current = currentSlug;
  const viewModeRef = useRef<ReviewViewMode>(viewMode);
  viewModeRef.current = viewMode;
  const entryIndexRef = useRef(0);
  const historySeededRef = useRef(false);

  useEffect(() => {
    if (historySeededRef.current || !settingsRestored || !currentSlug) return;
    historySeededRef.current = true;
    const seed = resolveSeedLocation(window.history.state, window.location.href, {
      slug: currentSlug,
      view: viewMode,
    });
    entryIndexRef.current = seed.index;
    const seeded = normalizeReviewView(seed.view);
    if (seed.adopted) {
      if (seed.slug !== currentSlugRef.current) setCurrentSlug(seed.slug);
      setSettings((previous) =>
        previous.viewMode === seeded.viewMode && (!seeded.inlineEdit || previous.inlineEdit)
          ? previous
          : { ...previous, viewMode: seeded.viewMode, inlineEdit: previous.inlineEdit || seeded.inlineEdit },
      );
      return;
    }
    window.history.replaceState(
      buildReviewHistoryState({ slug: seed.slug, view: seeded.viewMode, index: 0 }),
      "",
      buildReviewUrl({ slug: seed.slug, flagLabels: effectiveFlagLabels, flagSeverity: effectiveFlagSeverity, flagGroupBy: effectiveFlagGroupBy }),
    );
  }, [currentSlug, settingsRestored, viewMode, effectiveFlagLabels, effectiveFlagSeverity, effectiveFlagGroupBy]);

  const pushLocation = useCallback(
    (slug: string, view: ReviewViewMode, options?: { replace?: boolean }) => {
      const replace = options?.replace === true;
      const index = replace
        ? entryIndexRef.current
        : historySeededRef.current
          ? entryIndexRef.current + 1
          : 0;
      historySeededRef.current = true;
      if (!replace) {
        entryIndexRef.current = index;
      }
      const state = buildReviewHistoryState({ slug, view: normalizeReviewView(view).viewMode, index });
      const url = buildReviewUrl({ slug, flagLabels: effectiveFlagLabels, flagSeverity: effectiveFlagSeverity, flagGroupBy: effectiveFlagGroupBy });
      if (replace || index === 0) {
        window.history.replaceState(state, "", url);
      } else {
        window.history.pushState(state, "", url);
      }
    },
    [effectiveFlagGroupBy, effectiveFlagLabels, effectiveFlagSeverity],
  );

  const changeViewMode = useCallback(
    (view: ReviewViewMode) => {
      if (normalizeReviewView(view).inlineEdit) updateSettings({ viewMode: "webpage", inlineEdit: true });
    },
    [updateSettings],
  );

  return {
    settings,
    setSettings,
    settingsRestored,
    updateSettings,
    effectiveFlagLabels,
    effectiveFlagSeverity,
    effectiveFlagGroupBy,
    currentSlug,
    setCurrentSlug,
    currentSlugRef,
    viewModeRef,
    entryIndexRef,
    pushLocation,
    changeViewMode,
  };
}

export function useReviewNavigation({
  settings,
  visibleQueue,
  position,
  formDirty,
  clearTickError,
  guardNavigation,
}: {
  settings: ReviewSettingsState;
  visibleQueue: readonly ReviewQueueEntry[];
  position: number;
  formDirty: boolean;
  clearTickError: () => void;
  guardNavigation: (proceed: () => void) => void;
}) {
  const {
    currentSlugRef,
    viewModeRef,
    entryIndexRef,
    setCurrentSlug,
    setSettings,
    pushLocation,
  } = settings;


  const navigateTo = useCallback(
    (slug: string) => {
      if (slug === currentSlugRef.current) return;
      guardNavigation(() => {
        clearTickError();
        setCurrentSlug(slug);
        pushLocation(slug, viewModeRef.current);
        window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      });
    },
    [clearTickError, guardNavigation, currentSlugRef, pushLocation, setCurrentSlug, viewModeRef],
  );

  const goNext = useCallback(() => {
    const next = visibleQueue[position + 1];
    if (next) navigateTo(next.slug);
  }, [navigateTo, position, visibleQueue]);

  const goPrev = useCallback(() => {
    const previous = visibleQueue[position - 1];
    if (previous) navigateTo(previous.slug);
  }, [navigateTo, position, visibleQueue]);

  const canGoPrev = position > 0;
  const canGoNext = position < visibleQueue.length - 1;

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const target = resolveTraversedLocation(event.state, window.location.href);
      const targetSlug = target.slug;
      if (!targetSlug) return;
      const index = target.index ?? 0;
      if (formDirty && currentSlugRef.current) pushLocation(currentSlugRef.current, viewModeRef.current);
      guardNavigation(() => {
      if (formDirty) pushLocation(targetSlug, target.view, { replace: true });
      const changedArticle = targetSlug !== currentSlugRef.current;
      entryIndexRef.current = index;
      clearTickError();
      setCurrentSlug(targetSlug);
      const traversed = normalizeReviewView(target.view);
      setSettings((previous) =>
        previous.viewMode === traversed.viewMode && (!traversed.inlineEdit || previous.inlineEdit)
          ? previous
          : { ...previous, viewMode: traversed.viewMode, inlineEdit: previous.inlineEdit || traversed.inlineEdit },
      );
      if (changedArticle) {
        window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      }
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [clearTickError, currentSlugRef, entryIndexRef, setCurrentSlug, setSettings, formDirty, pushLocation, guardNavigation, viewModeRef]);

  return { navigateTo, goNext, goPrev, canGoPrev, canGoNext };
}
