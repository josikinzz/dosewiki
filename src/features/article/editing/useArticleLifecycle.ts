"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SubstanceArticle } from "@/schema";
import { PostgresError } from "@server/postgres/runtime/values";
import { sameArticleValue, validateArticleChange, type ArticleDocument } from "../../../../server/lib/articleLifecycleValidation";
import { articleChangeIssues, articleIssuesBlocking, describeArticleIssue } from "./articleIssues";
import { applyEditableFieldWrite, type EditableFieldValue } from "../../../../server/lib/articleFieldWrites";
import { readEditableFieldValue, resetPreviewField } from "./articlePreviewFields";
import { findEquivalentReference } from "../../../../lib/citations/referenceIdentity.mjs";
import { ArticleFieldCommitError, type ArticleEditContextValue } from "./ArticleEditContext";
import type { ProposalSummary } from "@/features/dev/tools/queue/queueModel";
import { articlePublicationNotice, type ArticlePublicationNotice } from "./publicationNotice";
import { articleSectionForPath, type ArticleEditorSection } from "../articleSections";
import { placeWords } from "./changeNote";
import { classifyLifecycleFailure, rebaseOntoSaved, type LifecycleAction, type LifecycleFailure } from "./articleSessionModel";
import type { FeedbackRef } from "@/features/intake/feedbackCorrection";
import { articleArrayIdentity, articleFieldChanges, type ArticleFieldChange } from "../../../../lib/proposals/articlePatch";
import { mergeOntoLatest, mergeThreeWay, sameValue, type MergeSide } from "../../../../lib/proposals/threeWayMerge";

export type ArticleRevision = {
  revisionId: string; actorEmail: string; createdAt: string; changes?: ArticleFieldChange[];
  before?: SubstanceArticle; after?: SubstanceArticle; summary: string; baseHash: string; resultHash: string;
};

export function revisionChanges(revision: ArticleRevision): ArticleFieldChange[] {
  return revision.changes ?? articleFieldChanges(revision.before, revision.after);
}

export function restoreChanges(revision: ArticleRevision): ArticleFieldChange[] {
  return revisionChanges(revision).map((change) => ({ path: change.path, before: change.after, after: change.before }));
}
export type ArticleBaseStatus = "current" | "exact" | "unknown";
type Snapshot = {
  article: SubstanceArticle & { slug?: string }; baseHash: string;
  draft: { article: SubstanceArticle; baseHash: string; version: number; revisionOf?: string; updatedAt?: string } | null;
  history: ArticleRevision[];
  draftVersion?: number;
  proposals?: ProposalSummary[];
  draftBaseHash?: string;
  draftBaseStatus?: ArticleBaseStatus;
  draftBaseArticle?: SubstanceArticle | null;
};
export const RECOVERY_PROTECTED_FIELDS = ["id", "slug", "editorial_review", "publicRevision"] as const;
const PROTECTED = new Set<string>(RECOVERY_PROTECTED_FIELDS);

export function articleAtRevision(hash: string, snapshots: Array<Snapshot | null | undefined>): SubstanceArticle | null {
  if (!hash) return null;
  for (const candidate of snapshots) {
    if (!candidate) continue;
    if (candidate.baseHash === hash) return candidate.article;
    if (candidate.draftBaseHash === hash && candidate.draftBaseStatus === "exact" && candidate.draftBaseArticle) return candidate.draftBaseArticle;
    for (const entry of candidate.history ?? []) {
      if (entry.after && entry.resultHash === hash) return entry.after;
      if (entry.before && entry.baseHash === hash) return entry.before;
    }
  }
  return null;
}

export function recoveryFieldsBetween(draft: SubstanceArticle, latest: SubstanceArticle): string[] {
  const local = draft as unknown as Record<string, unknown>;
  const live = latest as unknown as Record<string, unknown>;
  return [...Object.keys(live), ...Object.keys(local).filter((key) => !(key in live))]
    .filter((key) => !PROTECTED.has(key) && !sameValue(local[key], live[key]));
}

export function applyFieldsOntoLatest(draft: SubstanceArticle, latest: SubstanceArticle, fields: readonly string[]): SubstanceArticle {
  const allowed = new Set(recoveryFieldsBetween(draft, latest));
  const local = draft as unknown as Record<string, unknown>;
  const value: Record<string, unknown> = { ...(latest as unknown as Record<string, unknown>) };
  for (const field of fields) {
    if (!allowed.has(field)) continue;
    if (local[field] === undefined) delete value[field];
    else value[field] = local[field];
  }
  return value as unknown as SubstanceArticle;
}

export type ArticleLifecycleAction = "saveDraft" | "discardDraft" | "publish" | "submit" | "restore";

export type ArticleValidationIssue = { path: string; message: string; sectionId: ArticleEditorSection | null };

export function articleValidationIssues(article: SubstanceArticle, before: SubstanceArticle, publication = true): ArticleValidationIssue[] {
  try {
    validateArticleChange(before as unknown as ArticleDocument, article, publication);
    return [];
  } catch (failure) {
    if (failure instanceof PostgresError && failure.data && typeof failure.data === "object") {
      const data = failure.data as { path?: string; message?: string };
      const path = data.path ?? "article";
      const message = data.message ?? "The article change is invalid.";
      return [{ path, message: message.startsWith(`${path}: `) ? message.slice(path.length + 2) : message, sectionId: articleSectionForPath(path) }];
    }
    return [{ path: "article", message: failure instanceof Error ? failure.message : "The article change is invalid.", sectionId: null }];
  }
}

export function describeValidationIssue(issue: ArticleValidationIssue): string {
  return issue.path === "article" ? issue.message : `${placeWords(issue.path)}: ${issue.message}`;
}

export function issueConcernsField(issuePath: string, fieldPath: string): boolean {
  const within = (inner: string, outer: string) =>
    inner === outer || inner.startsWith(`${outer}.`) || inner.startsWith(`${outer}[`);
  return within(issuePath, fieldPath) || within(fieldPath, issuePath);
}

export function fieldIssueMessage(issues: ArticleValidationIssue[], fieldPath: string): string | null {
  return issues.find((issue) => issue.path !== "article" && issueConcernsField(issue.path, fieldPath))?.message ?? null;
}

export function articlePublicationErrors(article: SubstanceArticle, before: SubstanceArticle): ArticleValidationIssue[] {
  return articleValidationIssues(article, before);
}

export function useArticleLifecycle(slug: string, initialArticle: SubstanceArticle, active: boolean) {
  const [article, setArticle] = useState(initialArticle);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [recovery, setRecovery] = useState<Snapshot | null>(null);
  const [baselineRefreshRequired, setBaselineRefreshRequired] = useState(false);
  const [mergeChoices, setMergeChoices] = useState<Record<string, MergeSide>>({});
  const [savedArticle, setSavedArticle] = useState(initialArticle);
  const [baseHash, setBaseHash] = useState("");
  const [version, setVersion] = useState<number | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [publication, setPublication] = useState<ArticlePublicationNotice | null>(null);
  const [submittedProposalId, setSubmittedProposalId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [autosaving, setAutosaving] = useState(false);
  const [pendingAction, setPendingAction] = useState<LifecycleAction | null>(null);
  const [failure, setFailure] = useState<LifecycleFailure | null>(null);
  const [loading, setLoading] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [revisionOf, setRevisionOf] = useState<string | undefined>();
  const [feedbackRef, setFeedbackRef] = useState<FeedbackRef | undefined>();
  const [expired, setExpired] = useState(false);
  // History belongs only to this local preview. Replacing the baseline,
  // saving, or discarding must never resurrect a previous private revision.
  const [history, setHistory] = useState<{ past: SubstanceArticle[]; future: SubstanceArticle[] }>({ past: [], future: [] });
  const clearHistory = useCallback(() => { setHistory({ past: [], future: [] }); }, []);
  const current = useRef(article);
  current.current = article;
  useEffect(() => { setMergeChoices({}); }, [recovery]);
  const requestLock = useRef(false);
  const pending = useRef<{ identity: string; changeId: string } | null>(null);
  const readSnapshot = useCallback(async (signal?: AbortSignal, base?: string) => {
    const query = `slug=${encodeURIComponent(slug)}${base ? `&baseHash=${encodeURIComponent(base)}` : ""}`;
    const response = await fetch(`/api/dev/article-lifecycle?${query}`, { signal, cache: "no-store" });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) setExpired(true);
      throw new Error(data.error ?? "Could not load the current article and private draft.");
    }
    return data as Snapshot;
  }, [slug]);
  const adoptSnapshot = useCallback((next: Snapshot, published = false) => {
    setFailure(null);
    const value = published ? next.article : next.draft?.article ?? next.article;
    setSnapshot(next);
    setBaseHash(published ? next.baseHash : next.draft?.baseHash ?? next.baseHash);
    setRevisionOf(published ? undefined : next.draft?.revisionOf);
    setVersion(next.draftVersion ?? next.draft?.version ?? 0);
    clearHistory();
    current.current = value;
    setArticle(value);
    setSavedArticle(value);
    setExpired(false);
    setBaselineRefreshRequired(false);
    setRecovery(null);
  }, [clearHistory]);
  const load = useCallback(async (signal?: AbortSignal) => {
    if (requestLock.current || pending.current) {
      setError("Retry the unconfirmed change before loading another version. Your draft is kept.");
      return;
    }
    setError(null); setLoading(true);
    try {
      const next = await readSnapshot(signal);
      if (signal?.aborted || requestLock.current || pending.current) return;
      adoptSnapshot(next);
      return next;
    } catch (failure) {
      if (!signal?.aborted) setError(failure instanceof Error ? failure.message : "Could not load the article draft.");
    }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [readSnapshot, adoptSnapshot]);
  useEffect(() => {
    if (!active || snapshot || expired) return;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [active, snapshot, expired, load]);

  const preview = useCallback((next: SubstanceArticle, record = false) => {
    const previous = current.current;
    if (next !== previous) {
      if (!record) clearHistory();
      else if (!sameArticleValue(next, previous)) {
        setHistory(({ past }) => ({ past: [...past.slice(-39), previous], future: [] }));
      }
    }
    current.current = next;
    setArticle(next);
    setNotice(null);
    setPublication(null);
  }, [clearHistory]);
  const travel = useCallback((direction: "past" | "future") => {
    if (requestLock.current || pending.current || recovery || expired || baselineRefreshRequired) return;
    const next = history[direction][history[direction].length - 1];
    if (!next) return;
    const other = direction === "past" ? "future" : "past";
    setHistory({ ...history, [direction]: history[direction].slice(0, -1), [other]: [...history[other], current.current] });
    current.current = next;
    setArticle(next);
    setNotice(null);
    setPublication(null);
  }, [baselineRefreshRequired, expired, recovery, history]);
  const commit: ArticleEditContextValue["commit"] = useCallback(async (path, value, expected) => {
    const result = applyEditableFieldWrite(current.current as unknown as Record<string, unknown>, path, value, { expected });
    if (result.ok === false) throw new ArticleFieldCommitError(result.reason, result.conflict ? "FIELD_CONFLICT" : null);
    preview({ ...current.current, [result.topLevelKey]: result.topLevelValue }, true);
    return result.value;
  }, [preview]);
  const refreshStoredValue: ArticleEditContextValue["refreshStoredValue"] = useCallback((path, like) => {
    const stored = readEditableFieldValue(current.current, path);
    if (stored == null) return null;
    return typeof like === "string" ? (typeof stored === "string" ? stored : null) : (typeof stored === "string" ? null : stored);
  }, []);
  const addReference: ArticleEditContextValue["addReference"] = useCallback((reference) => {
    const references = current.current.references ?? [];
    const existing = findEquivalentReference(references, reference);
    if (existing?.id) return existing.id;
    // A reference inserted with a passage is part of that same undo step.
    const next = { ...current.current, references: [...references, reference] };
    current.current = next;
    setArticle(next);
    return reference.id;
  }, []);

  const refresh = useCallback(async () => {
    if (requestLock.current || pending.current) throw new Error("Retry the unconfirmed change before loading the latest version. Your draft is kept.");
    requestLock.current = true;
    setBusy(true); setError(null); setNotice(null);
    try {
      const next = await readSnapshot(undefined, baseHash || undefined);
      setRecovery(next);
      setExpired(false);
      return next;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not refresh the article. Your draft is retained.");
      throw failure;
    } finally { requestLock.current = false; setBusy(false); }
  }, [readSnapshot, baseHash]);
  const merge = useMemo(() => {
    if (!recovery) return null;
    const base = articleAtRevision(baseHash, [recovery, snapshot]);
    if (!base) return mergeOntoLatest<SubstanceArticle>(article, recovery.article, { choices: mergeChoices, ignore: RECOVERY_PROTECTED_FIELDS });
    return mergeThreeWay<SubstanceArticle>(base, article, recovery.article, { choices: mergeChoices, identity: articleArrayIdentity });
  }, [recovery, snapshot, baseHash, article, mergeChoices]);
  const recoveryFields = useMemo(() => recovery ? recoveryFieldsBetween(article, recovery.article) : [], [recovery, article]);
  const baseUnknown = recovery
    ? merge?.baseUnknown === true
    : !!snapshot && !!baseHash && baseHash !== snapshot.baseHash && articleAtRevision(baseHash, [snapshot]) === null;
  const chooseMerge = useCallback((path: string, side: MergeSide) => setMergeChoices((choices) => ({ ...choices, [path]: side })), []);
  const adoptMerged = useCallback((next: Snapshot, merged: SubstanceArticle, message: string) => {
    const value = { ...merged, id: next.article.id, slug: next.article.slug, editorial_review: next.article.editorial_review };
    setSnapshot(next);
    setBaseHash(next.baseHash);
    setVersion(next.draftVersion ?? next.draft?.version ?? 0);
    setSavedArticle(next.draft?.article ?? next.article);
    preview(value);
    setBaselineRefreshRequired(false);
    setRecovery(null);
    setNotice(message);
    setError(null); setFailure(null);
  }, [preview]);
  const applySelectedRecoveryFields = useCallback((fields?: readonly string[]) => {
    if (!recovery || requestLock.current || pending.current) throw new Error("Retry the unconfirmed change before loading the latest version.");
    const chosen = fields ?? Object.entries(mergeChoices).filter(([, side]) => side === "mine").map(([path]) => path);
    adoptMerged(recovery, applyFieldsOntoLatest(current.current, recovery.article, chosen),
      chosen.length
        ? "The latest published article is loaded with only the fields you selected re-applied. Review it before saving or publishing."
        : "The latest published article is loaded. None of your saved draft's fields were re-applied.");
  }, [recovery, mergeChoices, adoptMerged]);
  const reconcile = useCallback((keepDraft: boolean) => {
    if (!recovery || requestLock.current || pending.current) throw new Error("Retry the unconfirmed change before loading the latest version.");
    if (keepDraft) {
      if (!merge || merge.unresolved.length > 0) throw new Error("Choose a version for every field both of you changed before using the merged draft.");
      adoptMerged(recovery, merge.merged, merge.baseUnknown
        ? "The latest published article is loaded with only the fields you selected re-applied. Review it before saving or publishing."
        : "Your draft now holds your changes and the newer published ones, on the latest public revision. Review it before saving or publishing.");
      return;
    }
    adoptSnapshot(recovery);
    setNotice("Latest saved state loaded. Unsaved local edits were discarded; published content has not changed.");
    setError(null);
  }, [recovery, merge, adoptMerged, adoptSnapshot]);

  const act = useCallback(async (action: ArticleLifecycleAction, summary = "", revisionId?: string, candidate?: SubstanceArticle, options: { autosave?: boolean } = {}) => {
    const autosave = action === "publish" && options.autosave === true;
    if (!snapshot || expired || baselineRefreshRequired || recovery || requestLock.current) throw new Error("Article saving is unavailable. Load the latest published version and merge your edits; your local changes are kept.");
    const nextArticle = candidate ?? current.current;
    if (action === "publish" || action === "submit") {
      const issues = articleChangeIssues(nextArticle, snapshot.article, { publication: true, baseArticle: snapshot.draftBaseArticle ?? null });
      const problems = articleIssuesBlocking(issues, true, action === "submit");
      if (problems.length) {
        const text = problems.map(describeArticleIssue).join("\n");
        setError(text); throw new Error(text);
      }
    }
    const body = {
      action, slug, baseHash: action === "restore" ? snapshot.baseHash : baseHash,
      ...(action === "restore" ? { revisionId } : {}),
      ...(action === "saveDraft" || action === "publish" || action === "submit" ? { article: nextArticle } : {}),
      summary, ...(version === undefined ? {} : { draftVersion: version }),
      ...((action === "saveDraft" || action === "submit") && revisionOf ? { revisionOf } : {}),
      ...((action === "submit" || action === "publish") && feedbackRef ? { feedbackRef } : {}),
      ...(autosave ? { autosave: true } : {}),
    };
    const identity = JSON.stringify(body);
    if (pending.current && pending.current.identity !== identity) throw new Error("Your last change was not confirmed. Retry it before changing or discarding this draft.");
    if (!pending.current) pending.current = { identity, changeId: crypto.randomUUID() };
    if (candidate && !autosave) preview(candidate, true);
    requestLock.current = true;
    setError(null); setNotice(null); setFailure(null);
    if (autosave) setAutosaving(true);
    else { setBusy(true); setPublication(null); setPendingAction(action); }
    try {
      const response = await fetch("/api/dev/article-lifecycle", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, changeId: pending.current.changeId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) setExpired(true);
        const kind = classifyLifecycleFailure(response.status, data?.code);
        if (kind) {
          pending.current = null;
          setFailure({ kind, action, message: data.error ?? "The change was rejected. Your local changes are retained." });
        }
        throw new Error(data.error ?? "The change was rejected. Your local changes are retained.");
      }
      pending.current = null;
      setUncertain(false);
      setVersion(data.draftVersion ?? data.draft?.version ?? version ?? 0);
      if (action === "saveDraft") {
        clearHistory();
        setSavedArticle(nextArticle); preview(nextArticle);
        setSnapshot((previous) => previous ? { ...previous, draftVersion: data.draftVersion, draft: { article: nextArticle, baseHash, version: data.draftVersion ?? data.draft?.version ?? 0, revisionOf, updatedAt: new Date().toISOString() } } : previous);
        setNotice("Private draft saved. Published content has not changed.");
      } else if (action === "discardDraft") {
        setBaselineRefreshRequired(true);
        setSnapshot({ ...snapshot, draft: null, draftVersion: data.draftVersion });
        setRevisionOf(undefined);
        let fresh: Snapshot;
        try { fresh = await readSnapshot(); } catch {
          setError("The saved draft was discarded, but the current article could not be loaded. Your local copy is retained. Load the latest published version before continuing.");
          return;
        }
        if ((fresh.draftVersion ?? fresh.draft?.version ?? 0) !== data.draftVersion) {
          setRecovery(fresh);
          setNotice("The saved draft was discarded, then another tab changed it. Choose how to merge the latest saved version with your local copy.");
        } else {
          adoptSnapshot(fresh, true);
          setNotice("Private draft discarded. The current published article is loaded; published content has not changed.");
        }
      } else if (action === "submit") {
        preview(snapshot.article); setSavedArticle(snapshot.article); setBaseHash(snapshot.baseHash);
        setSnapshot({ ...snapshot, draft: null, draftVersion: data.draftVersion });
        setRevisionOf(undefined);
        setFeedbackRef(undefined);
        if (typeof data.proposalId === "string") setSubmittedProposalId(data.proposalId);
        setNotice("Submitted for review. Published content has not changed.");
      } else if (autosave) {
        const rebased = rebaseOntoSaved(nextArticle, current.current, data.article as SubstanceArticle);
        clearHistory();
        current.current = rebased;
        setArticle(rebased); setSavedArticle(data.article); setBaseHash(data.baseHash);
        setFeedbackRef(undefined);
        setSnapshot((previous) => ({ ...(previous ?? snapshot), article: data.article, baseHash: data.baseHash, draft: null, draftVersion: data.draftVersion }));
        setPublication(articlePublicationNotice(slug, data.publication));
      } else {
        preview(data.article); setSavedArticle(data.article); setBaseHash(data.baseHash);
        setRevisionOf(undefined);
        if (action === "publish") setFeedbackRef(undefined);
        setSnapshot({ article: data.article, baseHash: data.baseHash, draft: null, history: snapshot.history, draftVersion: data.draftVersion });
        const delivery = articlePublicationNotice(slug, data.publication);
        setPublication(delivery);
        setNotice(action === "restore" ? `Revision restored as a new change. ${delivery.message}` : delivery.message);
      }
      void fetch(`/api/dev/article-lifecycle?slug=${encodeURIComponent(slug)}`, { cache: "no-store" })
        .then(async (result) => { if (result.ok) { const fresh = await result.json() as Snapshot; setSnapshot((previous) => previous ? { ...previous, history: fresh.history, proposals: fresh.proposals } : previous); } }).catch(() => {});
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "No confirmation received. Keep your draft and retry the same action to confirm it.";
      setUncertain(pending.current !== null);
      setError(pending.current ? `No confirmation received. Retry your last change to confirm it. ${message}` : message); throw failure;
    } finally { requestLock.current = false; setBusy(false); setAutosaving(false); setPendingAction(null); }
  }, [clearHistory, snapshot, expired, baselineRefreshRequired, recovery, slug, baseHash, version, preview, revisionOf, feedbackRef, readSnapshot, adoptSnapshot]);
  const retry = useCallback(async () => {
    if (!pending.current) return false;
    const request = JSON.parse(pending.current.identity);
    const autosave = request.autosave === true;
    await act(request.action, request.summary, request.revisionId, request.article, { autosave });
    return autosave;
  }, [act]);
  const discardLocal = useCallback(() => {
    if (requestLock.current || pending.current || baselineRefreshRequired || recovery) return;
    clearHistory();
    preview(savedArticle);
    setBaseHash(snapshot?.draft?.baseHash ?? snapshot?.baseHash ?? "");
    setRevisionOf(snapshot?.draft?.revisionOf);
  }, [savedArticle, clearHistory, preview, snapshot, baselineRefreshRequired, recovery]);
  const discardSavedDraft = useCallback(async () => {
    const source = recovery ?? snapshot;
    if (!source || requestLock.current || pending.current) throw new Error("Retry the unconfirmed change before discarding the saved draft.");
    requestLock.current = true;
    setBusy(true); setError(null); setNotice(null); setFailure(null); setPublication(null); setPendingAction("discardDraft");
    try {
      if (source.draft) {
        const response = await fetch("/api/dev/article-lifecycle", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "discardDraft", slug, baseHash: source.baseHash, changeId: crypto.randomUUID(), summary: "", draftVersion: source.draftVersion ?? source.draft.version }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) setExpired(true);
          const kind = classifyLifecycleFailure(response.status, data?.code);
          const message = data.error ?? "The saved draft was not discarded. Your local changes are retained.";
          if (kind) setFailure({ kind, action: "discardDraft", message });
          throw new Error(message);
        }
      }
      const fresh = await readSnapshot();
      adoptSnapshot(fresh, true);
      setFeedbackRef(undefined);
      setNotice(source.draft
        ? "Saved draft discarded. The latest published article is loaded; published content has not changed."
        : "The latest published article is loaded; published content has not changed.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The saved draft was not discarded. Your local changes are retained.");
      throw failure;
    } finally { requestLock.current = false; setBusy(false); setPendingAction(null); }
  }, [recovery, snapshot, slug, readSnapshot, adoptSnapshot]);
  const getArticle = useCallback(() => current.current, []);
  const published = snapshot?.article ?? initialArticle;
  const isFieldChanged = useCallback((path: string) => {
    const before = readEditableFieldValue(published, path, article);
    const after = readEditableFieldValue(article, path);
    if (before === null && after !== null) {
      if (typeof after === "string") return after !== "" || path.endsWith("]");
      return after.min !== null || after.max !== null || after.unit !== "";
    }
    return JSON.stringify(before) !== JSON.stringify(after);
  }, [published, article]);
  const dirty = useMemo(() => JSON.stringify(article) !== JSON.stringify(savedArticle) || !!snapshot?.draft && baseHash !== snapshot.draft.baseHash, [article, savedArticle, snapshot?.draft, baseHash]);
  const resetField = (path: string, expected: EditableFieldValue) => {
    preview(resetPreviewField(current.current, published, path, expected), true);
  };
  return { article, published, isFieldChanged, resetField, travel,
    canUndo: history.past.length > 0, canRedo: history.future.length > 0, history: snapshot?.history ?? [],
    hasDraft: !!snapshot?.draft, draftSavedAt: snapshot?.draft?.updatedAt ?? null, pendingAction, failure, clearFailure: () => setFailure(null), publishedHash: snapshot?.baseHash, loaded: !!snapshot, expired, ready: !!snapshot && !expired && !baselineRefreshRequired, busy: busy || loading, autosaving, error, notice, publication, commit, refreshStoredValue, addReference, preview, act, discardLocal,
    dirty, load, refresh, recovery, merge, mergeChoices, chooseMerge, reconcile, cancelRecovery: () => setRecovery(null),
    baseUnknown, draftBaseStatus: (recovery ?? snapshot)?.draftBaseStatus ?? null, draftBaseArticle: (recovery ?? snapshot)?.draftBaseArticle ?? null, recoveryFields, applySelectedRecoveryFields, discardSavedDraft, baselineRefreshRequired, getArticle, uncertain, retry, revisionOf, setRevisionOf, feedbackRef, setFeedbackRef, proposals: snapshot?.proposals ?? [], submittedProposalId };
}
