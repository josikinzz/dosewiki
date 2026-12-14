"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";

import { ErrorBoundary } from "@/components/common/ErrorBoundary";
import { ExpandIndicator } from "@/components/common/ExpandButton";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { ArticleChangeDiff, articleFieldChanges } from "@/features/article/editing/ArticleChangeDiff";
import { countChanges, safetyChanges } from "@/features/article/editing/articleSessionModel";
import { LoadErrorState, Notice } from "@/features/dev/components";
import { RelativeDay } from "@/features/dev/tools/home/homeParts";
import type { SubstanceArticle } from "@/schema";

import { devFetch } from "../devFetch";
import { signOffCredit } from "./reviewQueue";

const PANEL_ID = "review-changes-since-review";

interface ReviewChanges {
  signed: SubstanceArticle;
  current: SubstanceArticle;
}

export type ComparisonPhase = "idle" | "loading" | "failed" | "ready";
export interface ComparisonControl { show: () => void }

function isArticle(value: unknown, slug: string): value is SubstanceArticle {
  return !!value && typeof value === "object" && "slug" in value && value.slug === slug;
}

export interface ReviewChangesSinceReviewProps {
  slug: string;
  name: string;
  reviewedRevision: string;
  reviewedBy?: string;
  reviewedAt?: string;
  recommendedBy?: string;
  publishedRevision: string;
  ref: Ref<ComparisonControl>;
  onPhaseChange: (phase: ComparisonPhase) => void;
}

export function ReviewChangesSinceReview({
  slug, name, reviewedRevision, publishedRevision, reviewedBy, reviewedAt, recommendedBy, ref, onPhaseChange,
}: ReviewChangesSinceReviewProps) {
  const credit = signOffCredit({ reviewedBy, recommendedBy });
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [changes, setChanges] = useState<ReviewChanges | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const fail = (message: string) => {
    setChanges(null);
    setError(message);
    onPhaseChange("failed");
  };
  const load = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(null);
    onPhaseChange("loading");
    const failure = "Unable to load the changes since review.";
    try {
      const params = new URLSearchParams({ slug, since: reviewedRevision });
      const payload = await devFetch(`/api/dev/review-revisions?${params}`, {
        signal: controller.signal,
        messages: { failure, network: failure },
      });
      if (controller.signal.aborted) return;
      if (payload.slug !== slug || payload.revision !== reviewedRevision || payload.publishedRevision !== publishedRevision) {
        throw new Error("The comparison does not match this version. Reload the article to check the latest changes.");
      }
      if (!isArticle(payload.signed, slug) || !isArticle(payload.current, slug)) throw new Error(failure);
      // A collapsed panel can cache the response. Only the rendered diff reports readiness.
      onPhaseChange("idle");
      setChanges({ signed: payload.signed, current: payload.current });
    } catch (loadError) {
      if (!controller.signal.aborted) fail(loadError instanceof Error ? loadError.message : failure);
    } finally {
      request.current = null;
      setLoading(false);
    }
  };

  const show = () => {
    setOpen(true);
    if (!changes) void load();
  };
  useImperativeHandle(ref, () => ({
    show() {
      show();
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      sectionRef.current?.scrollIntoView?.({ block: "start", behavior: reduce ? "auto" : "smooth" });
      sectionRef.current?.focus({ preventScroll: true });
    },
  }));

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label="Changed since review"
      className="theme-review-stale-notice rounded-card border scroll-mt-[calc(var(--review-bar-height,3.5rem)+1rem)] outline-none"
    >
      <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 gap-3">
          <Icon icon="lucide:git-compare" size={16} className="theme-text-secondary mt-0.5 shrink-0" aria-hidden />
          <div className="min-w-0 space-y-0.5 wrap-anywhere text-sm">
            <p className="theme-text-primary">
              <span className="font-semibold">Changed since review.</span>{" "}
              {name} changed after its sign-off{credit ? ` (${credit})` : ""}.
            </p>
            <p className="theme-text-muted">
              {reviewedAt ? <>Signed off <RelativeDay iso={reviewedAt} />. </> : null}
              Check what changed before deciding.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0 gap-2 self-start sm:self-auto"
          onClick={() => open ? setOpen(false) : show()}
          aria-expanded={open}
          aria-controls={PANEL_ID}
        >
          {open ? "Hide changes since review" : "Show changes since review"}
          <ExpandIndicator isExpanded={open} />
        </Button>
      </div>
      <div id={PANEL_ID} hidden={!open} className="border-t border-dose-border p-4">
        {loading ? (
          <p role="status" className="theme-text-muted flex items-center gap-2 text-sm">
            <Icon icon="lucide:loader-circle" size={14} className="animate-spin motion-reduce:animate-none" aria-hidden />
            Loading the changes since review
          </p>
        ) : null}
        {error ? <LoadErrorState what="the changes since review" message={error} onRetry={() => void load()} /> : null}
        {open && changes ? (
          <ErrorBoundary name="review-comparison" fallback={() => <ComparisonFailed onFailed={fail} />}>
            <ChangesSinceSignOff {...changes} onPhaseChange={onPhaseChange} />
          </ErrorBoundary>
        ) : null}
      </div>
    </section>
  );
}

function ComparisonFailed({ onFailed }: { onFailed: (message: string) => void }) {
  useEffect(() => onFailed("The changes could not be displayed."), [onFailed]);
  return null;
}

function ChangesSinceSignOff({ signed, current, onPhaseChange }: ReviewChanges & Pick<ReviewChangesSinceReviewProps, "onPhaseChange">) {
  useEffect(() => onPhaseChange("ready"), [onPhaseChange]);
  const all = articleFieldChanges(signed, current);
  const safety = safetyChanges(all);
  return (
    <div className="space-y-4">
      <p className="theme-text-muted text-sm">
        {all.length === 0 ? "No article fields changed; only the molecule or a stored detail moved." : `${countChanges(all.length)} since the sign-off.`}
      </p>
      {safety.length > 0 ? (
        <Notice
          tone="warning"
          title={safety.length === 1 ? "A dose, duration or interaction changed" : `${safety.length} dose, duration and interaction changes`}
          message={<>Readers dose and combine by these values. Check each before and after, including the unit.<div className="mt-3"><ArticleChangeDiff changes={safety} /></div></>}
          className="text-sm"
        />
      ) : null}
      <ArticleChangeDiff before={signed} after={current} />
    </div>
  );
}
