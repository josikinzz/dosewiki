"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";

import type { QueueStatus } from "./reviewStatusNames";
import type { SubstanceArticle } from "@/schema";
import {
  editorialReviewSchema,
  isRecommendationStale,
  type EditorialReview,
  type ReviewRecommendation,
} from "@/schema/substance/editorial";
import type { ReviewStatus } from "../substance-editor/types";
import { resolveEditorArticleSlug } from "../../context/devModeUtils";
import {
  resolveReviewCelebration,
  type ReviewCelebration,
} from "./reviewDelight";
import type {
  ReviewQueueEntry,
  ReviewQueueGroup,
  ReviewStatusOverrides,
} from "./reviewQueue";
import { devPost } from "../devFetch";
import { crossedMilestone } from "./reviewSettings";
import {
  BATCH_SIGN_OFF_CHUNK,
  describeReviewRefusal,
  ReviewWriteRefusal,
  type ReviewRefusalKind,
} from "./reviewDockModel";

const UNDO_WINDOW_MS = 30_000;
const MILESTONE_MS = 4000;
const SECTION_CELEBRATION_MS = 4500;
const GROUP_CELEBRATION_MS = 6000;

export function hasSignOff(status: QueueStatus): status is "completed" | "stale" | "unverified" {
  return status === "completed" || status === "stale" || status === "unverified";
}

async function postReview(body: { slug: string; status: ReviewStatus; revision?: string } | { action: "recommend"; slug: string; revision: string; note: string }) {
  const failure = "Unable to save this review. Try again.";
  const payload = await devPost("/api/dev/editorial-review", body, {
    messages: { failure, network: failure },
    onError: (status, data) => new ReviewWriteRefusal(describeReviewRefusal(status, data, failure)),
  });
  const review = editorialReviewSchema.safeParse(payload.editorial_review);
  if (payload.slug !== body.slug || !review.success) throw new Error("The server did not confirm this review. Reload the article to check its status.");
  return review.data;
}

function seenStatus(entry: ReviewQueueEntry): { status: QueueStatus; revision?: string } {
  return {
    status: entry.status,
    ...(entry.reviewedRevision ? { revision: entry.reviewedRevision } : {}),
  };
}

interface ReviewOverlays {
  overrides: ReviewStatusOverrides;
  setOverrides: Dispatch<SetStateAction<ReviewStatusOverrides>>;
}

export function useReviewOverlays(): ReviewOverlays {
  const [overrides, setOverrides] = useState<ReviewStatusOverrides>({});
  return { overrides, setOverrides };
}

interface ReviewLastTick {
  slug: string;
  name: string;
  previous: QueueStatus;
  previousRevision?: string;
  publishedRevision?: string;
  status: ReviewStatus;
}

export interface ReviewStatusWrites {
  isTicking: boolean;
  tickError: string | null;
  tickRefusal: ReviewRefusalKind | null;
  clearTickError: () => void;
  lastTick: ReviewLastTick | null;
  canSignOff: boolean;
  canRecommend: boolean;
  currentRecommendation: { recommendation: ReviewRecommendation; stale: boolean } | null;
  lastRecommended: string | null;
  recommendReviewed: (note: string) => Promise<void>;
  currentHydrated: boolean;
  milestone: number | null;
  celebration: (ReviewCelebration & { id: number }) | null;
  toggleReviewed: () => void;
  toggleHold: (removeSignOff?: boolean) => void;
  canUndo: boolean;
  undoLastTick: () => void;
  dismissCelebration: () => void;
}

export function useReviewStatusWrites({
  current,
  typedArticles,
  queueGroups,
  reviewedCount,
  setOverrides,
  canSignOff,
  canRecommend = false,
  currentHydrated,
  queue,
}: {
  current: ReviewQueueEntry | null;
  typedArticles: SubstanceArticle[];
  queueGroups: ReviewQueueGroup[];
  reviewedCount: number;
  setOverrides: ReviewOverlays["setOverrides"];
  canSignOff: boolean;
  canRecommend?: boolean;
  currentHydrated: boolean;
  queue: ReviewQueueEntry[];
}): ReviewStatusWrites {
  const [isTicking, setIsTicking] = useState(false);
  const [tickError, setTickErrorText] = useState<string | null>(null);
  const [tickRefusal, setTickRefusal] = useState<ReviewRefusalKind | null>(null);
  const setTickError = useCallback((message: string | null, kind: ReviewRefusalKind | null = null) => {
    setTickErrorText(message);
    setTickRefusal(message ? kind ?? "failed" : null);
  }, []);
  const [lastTick, setLastTick] = useState<ReviewLastTick | null>(null);
  const [milestone, setMilestone] = useState<number | null>(null);
  const [celebration, setCelebration] = useState<
    (ReviewCelebration & { id: number }) | null
  >(null);

  const [recommendations, setRecommendations] = useState<Record<string, ReviewRecommendation>>({});
  const [lastRecommended, setLastRecommended] = useState<string | null>(null);
  const recommendTimerRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const milestoneTimerRef = useRef<number | null>(null);
  const celebrationIdRef = useRef(0);
  const celebrationTimerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
      if (milestoneTimerRef.current !== null) window.clearTimeout(milestoneTimerRef.current);
      if (celebrationTimerRef.current !== null) window.clearTimeout(celebrationTimerRef.current);
      if (recommendTimerRef.current !== null) window.clearTimeout(recommendTimerRef.current);
    },
    [],
  );

  const clearTickError = useCallback(() => setTickError(null), [setTickError]);

  const setReviewStatus = useCallback(
    async (
      slug: string,
      name: string,
      status: ReviewStatus,
      baseStatus: ReviewStatus,
      previous: { status: QueueStatus; revision?: string },
      options: { isUndo?: boolean; revision?: string; publishedRevision?: string } = {},
    ) => {
      if (status === "completed" && (!canSignOff || !options.revision)) return;
      setIsTicking(true);
      setTickError(null);
      const previousReviewed = reviewedCount;
      try {
        const persistedReview = await postReview({
          slug, status,
          ...(status === "completed" ? { revision: options.revision } : {}),
        });
        if (persistedReview.status !== status || (status === "completed" && persistedReview.reviewed_revision !== options.revision)) {
          throw new Error("The saved status could not be verified. Reload this article before deciding again.");
        }
        setOverrides((previous) => ({
          ...previous,
          [slug]: { status, baseStatus, review: persistedReview },
        }));

        if (options?.isUndo) {
          setLastTick(null);
        } else {
          setLastTick({
            slug,
            name,
            previous: previous.status,
            publishedRevision: options.publishedRevision,
            ...(previous.revision ? { previousRevision: previous.revision } : {}),
            status,
          });
          if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
          undoTimerRef.current = window.setTimeout(
            () => setLastTick(null),
            UNDO_WINDOW_MS,
          );
        }

        if (status === "completed" && !options?.isUndo) {

          const finished = resolveReviewCelebration(queueGroups, slug);
          if (finished) {
            celebrationIdRef.current += 1;
            setCelebration({ ...finished, id: celebrationIdRef.current });
            if (celebrationTimerRef.current !== null) {
              window.clearTimeout(celebrationTimerRef.current);
            }
            celebrationTimerRef.current = window.setTimeout(
              () => setCelebration(null),
              finished.level === "group"
                ? GROUP_CELEBRATION_MS
                : SECTION_CELEBRATION_MS,
            );
          }

          const mark = finished
            ? null
            : crossedMilestone(previousReviewed, previousReviewed + 1);
          if (mark !== null) {
            setMilestone(mark);
            if (milestoneTimerRef.current !== null) {
              window.clearTimeout(milestoneTimerRef.current);
            }
            milestoneTimerRef.current = window.setTimeout(
              () => setMilestone(null),
              MILESTONE_MS,
            );
          }
        }
      } catch (error) {
        setTickError(
          error instanceof Error
            ? error.message
            : "Failed to update review status.",
          error instanceof ReviewWriteRefusal ? error.kind : "failed",
        );
      } finally {
        setIsTicking(false);
      }
    },
    [canSignOff, queueGroups, reviewedCount, setOverrides, setTickError],
  );

  const articleStatus = useCallback((entrySlug: string): ReviewStatus => {
    const record = typedArticles.find((candidate) => resolveEditorArticleSlug(candidate) === entrySlug);
    const raw = record?.editorial_review?.status;
    return raw === "in_progress" || raw === "completed" ? raw : "needed";
  }, [typedArticles]);

  const canDecide = currentHydrated && !isTicking;
  const toggleReviewed = useCallback(() => {
    if (!current?.publishedRevision || !canDecide || !canSignOff) return;
    const signing = current.status !== "completed";
    void setReviewStatus(
      current.slug,
      current.name,
      signing ? "completed" : "needed",
      articleStatus(current.slug),
      seenStatus(current),
      { revision: current.publishedRevision, publishedRevision: current.publishedRevision },
    );
  }, [articleStatus, canDecide, canSignOff, current, setReviewStatus]);

  const toggleHold = useCallback((removeSignOff = false) => {
    if (!current || isTicking || !(canSignOff || canRecommend)) return;
    if (hasSignOff(current.status) !== removeSignOff) return;
    void setReviewStatus(
      current.slug,
      current.name,
      current.status === "in_progress" ? "needed" : "in_progress",
      articleStatus(current.slug),
      seenStatus(current),
      { publishedRevision: current.publishedRevision },
    );
  }, [articleStatus, canRecommend, canSignOff, current, isTicking, setReviewStatus]);

  const currentRecommendation = (() => {
    if (!current?.publishedRevision || current.status === "completed") return null;
    const record = typedArticles.find((candidate) => resolveEditorArticleSlug(candidate) === current.slug);
    const recommendation = recommendations[current.slug] ?? record?.editorial_review?.recommendation;
    if (!recommendation) return null;
    return {
      recommendation,
      stale: isRecommendationStale(recommendation, current.publishedRevision),
    };
  })();

  const recommendReviewed = useCallback(async (note: string) => {
    if (!current?.publishedRevision || !canDecide || !canRecommend || current.status === "completed") return;
    if (currentRecommendation && !currentRecommendation.stale) return;
    const { slug, name } = current;
    setIsTicking(true);
    setTickError(null);
    try {
      const { recommendation } = await postReview({
        action: "recommend", slug, note: note.trim(), revision: current.publishedRevision,
      });
      if (!recommendation || recommendation.revision !== current.publishedRevision) {
        throw new Error("The recommendation could not be verified. Reload this article before recommending again.");
      }
      setRecommendations((previous) => ({ ...previous, [slug]: recommendation }));
      setLastRecommended(name);
      if (recommendTimerRef.current !== null) window.clearTimeout(recommendTimerRef.current);
      recommendTimerRef.current = window.setTimeout(() => setLastRecommended(null), UNDO_WINDOW_MS);
    } catch (error) {
      setTickError(
        error instanceof Error ? error.message : "Unable to record the recommendation.",
        error instanceof ReviewWriteRefusal ? error.kind : "failed",
      );
    } finally {
      setIsTicking(false);
    }
  }, [canDecide, canRecommend, current, currentRecommendation, setTickError]);

  const dismissCelebration = useCallback(() => {
    if (celebrationTimerRef.current !== null) {
      window.clearTimeout(celebrationTimerRef.current);
      celebrationTimerRef.current = null;
    }
    setCelebration(null);
  }, []);

  const undoEntry = lastTick && queue.find((entry) => entry.slug === lastTick.slug);
  const canUndo = Boolean(lastTick && undoEntry && undoEntry.status === lastTick.status &&
    undoEntry.publishedRevision === lastTick.publishedRevision &&
    (hasSignOff(lastTick.previous)
      ? canSignOff && lastTick.previousRevision && lastTick.publishedRevision
      : canSignOff || (canRecommend && lastTick.status !== "completed")));
  const undoLastTick = useCallback(() => {
    if (!canUndo || !lastTick || isTicking) return;
    void setReviewStatus(
      lastTick.slug,
      lastTick.name,
      hasSignOff(lastTick.previous) ? "completed" : lastTick.previous,
      articleStatus(lastTick.slug),
      { status: lastTick.status },
      { isUndo: true, revision: lastTick.previousRevision },
    );
  }, [articleStatus, canUndo, isTicking, lastTick, setReviewStatus]);

  return {
    isTicking,
    tickError,
    tickRefusal,
    clearTickError,
    lastTick,
    canSignOff,
    canRecommend,
    currentRecommendation,
    lastRecommended,
    recommendReviewed,
    currentHydrated,
    milestone,
    celebration,
    toggleReviewed,
    toggleHold,
    canUndo,
    undoLastTick,
    dismissCelebration,
  };
}

export interface BatchSignOffItem {
  slug: string;
  name: string;
  publishedRevision: string;
}

export interface BatchSignOffResult {
  signed: string[];
  skipped: Array<{ slug: string; name: string; reason: string }>;
}

async function postBatchSignOff(items: readonly BatchSignOffItem[]) {
  const failure = "Unable to confirm these reviews. Try again.";
  const payload = await devPost("/api/dev/review/batch-sign-off", {
    items: items.map(({ slug, publishedRevision }) => ({ slug, publishedRevision })),
  }, {
    messages: { failure, network: failure },
    onError: (status, data) => new ReviewWriteRefusal(describeReviewRefusal(status, data, failure)),
  });
  const signed = Array.isArray(payload.signed) ? payload.signed.filter((slug: unknown): slug is string => typeof slug === "string") : [];
  const skipped = Array.isArray(payload.skipped)
    ? payload.skipped.flatMap((entry: unknown) => {
        if (!entry || typeof entry !== "object") return [];
        const { slug, reason } = entry as { slug?: unknown; reason?: unknown };
        return typeof slug === "string" ? [{ slug, reason: typeof reason === "string" ? reason : "Not confirmed." }] : [];
      })
    : [];
  const reviews = payload.reviews && typeof payload.reviews === "object" ? payload.reviews as Record<string, unknown> : {};
  return { signed, skipped, reviews };
}

export interface ReviewBatchSignOff {
  running: boolean;
  result: BatchSignOffResult | null;
  error: string | null;
  errorKind: ReviewRefusalKind | null;
  signOff: (items: readonly BatchSignOffItem[]) => Promise<void>;
  clear: () => void;
}

export function useReviewBatchSignOff({
  typedArticles,
  setOverrides,
  canSignOff,
}: {
  typedArticles: SubstanceArticle[];
  setOverrides: ReviewOverlays["setOverrides"];
  canSignOff: boolean;
}): ReviewBatchSignOff {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<BatchSignOffResult | null>(null);
  const [error, setError] = useState<{ message: string; kind: ReviewRefusalKind } | null>(null);

  const signOff = useCallback(async (items: readonly BatchSignOffItem[]) => {
    if (!canSignOff || items.length === 0) return;
    setRunning(true);
    setError(null);
    setResult(null);
    const names = new Map(items.map((item) => [item.slug, item.name]));
    const outcome: BatchSignOffResult = { signed: [], skipped: [] };
    try {
      for (let start = 0; start < items.length; start += BATCH_SIGN_OFF_CHUNK) {
        const chunk = items.slice(start, start + BATCH_SIGN_OFF_CHUNK);
        const revisions = new Map(chunk.map((item) => [item.slug, item.publishedRevision]));
        const { signed, skipped, reviews } = await postBatchSignOff(chunk);
        const confirmed: Record<string, EditorialReview> = {};
        for (const slug of signed) {
          const review = editorialReviewSchema.safeParse(reviews[slug]);
          if (!revisions.has(slug) || !review.success || review.data.status !== "completed" || review.data.reviewed_revision !== revisions.get(slug)) {
            outcome.skipped.push({ slug, name: names.get(slug) ?? slug, reason: "Saved, but not verified. Reload to check its status." });
            continue;
          }
          confirmed[slug] = review.data;
          outcome.signed.push(slug);
        }
        for (const entry of skipped) outcome.skipped.push({ ...entry, name: names.get(entry.slug) ?? entry.slug });
        setOverrides((previous) => {
          const next = { ...previous };
          for (const [slug, review] of Object.entries(confirmed)) {
            const record = typedArticles.find((candidate) => resolveEditorArticleSlug(candidate) === slug);
            const raw = record?.editorial_review?.status;
            const baseStatus: ReviewStatus = raw === "in_progress" || raw === "completed" ? raw : "needed";
            next[slug] = { status: "completed", baseStatus, review };
          }
          return next;
        });
      }
    } catch (failure) {
      setError({
        message: failure instanceof Error ? failure.message : "Unable to confirm these reviews.",
        kind: failure instanceof ReviewWriteRefusal ? failure.kind : "failed",
      });
    } finally {
      setResult(outcome.signed.length > 0 || outcome.skipped.length > 0 ? outcome : null);
      setRunning(false);
    }
  }, [canSignOff, setOverrides, typedArticles]);

  const clear = useCallback(() => {
    setResult(null);
    setError(null);
  }, []);

  return { running, result, error: error?.message ?? null, errorKind: error?.kind ?? null, signOff, clear };
}
