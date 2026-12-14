"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type {
  DataTripReportImportPayload,
  TripReportSubmissionRow,
  TripReportSubmissionStatus,
} from "@/features/reports/submissions/tripReportSubmissions";
import { useDirtyGuard, useUnsavedWork } from "@/features/dev/components";
import { INTAKE_STATUS_LABEL, TRIP_REPORT_INTAKE_STATUS } from "@/features/intake/intakeStatus";
import { canTransitionTripReportSubmission } from "@/features/reports/submissions/tripReportSubmissionStatus";
import { invalidateDevRailBadge } from "@/features/dev/pages/useDevRailBadges";
import type { TripReportEditableFields } from "../../../../../server/lib/tripReportEditing";
import type { EditorSaveRequest } from "./PortalReportEditor";
import type { AttributionChoice } from "./PortalAttribution";
import { assignReportOwner } from "../my-reports/myReportsModel";
import { assignedNotice, publishedNotice } from "../my-reports/ownershipCopy";
import {
  classifyRefusal,
  FREEZE_DECISION_COPY,
  FREEZE_SAVE_COPY,
  type WriteRefusal,
} from "./submissionReviewModel";
import {
  bucketOf,
  defaultSortFor,
  EMPTY_PORTAL_FACETS,
  filterPortalRows,
  groupPortalRows,
  portalStats,
  toPortalRowFromReport,
  toPortalRowFromSubmission,
  type PortalBucket,
  type PortalFacets,
  type PortalGroupBy,
  type PortalRow,
  type PortalSort,
} from "./tripReportPortalModel";
import { readError, useTripReportPortalCorpus } from "./useTripReportPortalCorpus";

const RECORD_API = "/api/dev/trip-reports/record";
const SUBMISSION_DETAIL_API = "/api/trip-report-submissions/queue";

type ReportDetail = { id: string; fields: TripReportEditableFields; revision: string };

type DetailState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string };

export type PortalNotice = {
  tone: "success" | "danger" | "info" | "warning";
  message: string;
  title?: string;
  kind?: "decision" | "conflict" | "claim" | "frozen" | "published" | "loaded";
};
type Feedback = PortalNotice;

export type PortalPendingAction =
  | TripReportSubmissionStatus
  | "claim"
  | "release"
  | "reopen"
  | "undo"
  | "preview"
  | "publish"
  | "assign"
  | "save"
  | "delete"
  | "latest";

export type ListNotice = { tone: "success" | "danger" | "warning"; message: string };

const DISCARD_COPY = {
  description: "This report has changes that were not saved. Discarding them leaves the live page as it is now.",
};

export function useTripReportPortalController(initialSubmissionId?: string) {
  const { corpus, load, loadPublished, loadSubmissionIndex, updateReports, replaceSubmission } =
    useTripReportPortalCorpus();

  const [bucket, setBucket] = useState<PortalBucket>("needs");
  const [query, setQuery] = useState("");
  const [facets, setFacets] = useState<PortalFacets>(EMPTY_PORTAL_FACETS);
  const [groupBy, setGroupBy] = useState<PortalGroupBy>("none");
  const [sortChoice, setSortChoice] = useState<PortalSort | null>(null);
  const sort = sortChoice ?? defaultSortFor(bucket);
  const setSort = useCallback((next: PortalSort) => setSortChoice(next), []);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [detailState, setDetailState] = useState<DetailState>({ status: "idle" });
  const [draft, setDraft] = useState<TripReportEditableFields | null>(null);
  const [pending, setPending] = useState<PortalPendingAction | null>(null);
  const busy = pending !== null;
  const setBusy = (next: PortalPendingAction | false) => setPending(next === false ? null : next);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [promotionPayload, setPromotionPayload] = useState<DataTripReportImportPayload | null>(null);
  const [claim, setClaim] = useState<{ name: string; key: string } | null>(null);
  const [noteDraft, setNoteDraft] = useState<{ id: string; text: string } | null>(null);
  const [submissionDetail, setSubmissionDetail] = useState<TripReportSubmissionRow | null>(null);
  const [assignable, setAssignable] = useState<{ slug: string; email: string } | null>(null);
  const [lastDecision, setLastDecision] = useState<{
    id: string;
    title: string;
    from: TripReportSubmissionStatus;
    to: TripReportSubmissionStatus;
  } | null>(null);
  const [checkedIds, setCheckedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [bulkFeedback, setBulkFeedback] = useState<Feedback | null>(null);
  const [listNotice, setListNotice] = useState<ListNotice | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const openReportRef = useRef<string | null>(null);

  const loadReportBody = useCallback(async (id: string) => {
    openReportRef.current = id;
    setDetailState({ status: "loading" });

    try {
      const response = await fetch(`${RECORD_API}?id=${encodeURIComponent(id)}`);
      if (openReportRef.current !== id) {
        return;
      }

      if (!response.ok) {
        setDetailState({
          status: "error",
          message: await readError(response, "Failed to load that report."),
        });
        return;
      }

      const payload = await response.json();
      const fields = payload?.report?.fields as TripReportEditableFields | undefined;
      const revision = payload?.report?.revision;
      if (openReportRef.current !== id) {
        return;
      }

      if (!fields || typeof revision !== "string") {
        setDetailState({ status: "error", message: "That report came back empty." });
        return;
      }

      setDetail({ id, fields, revision });
      setDraft(structuredClone(fields));
      setDetailState({ status: "idle" });
    } catch {
      if (openReportRef.current === id) {
        setDetailState({ status: "error", message: "Network error while loading the report." });
      }
    }
  }, []);

  const loadSubmissionDetail = useCallback(async (id: string) => {
    openReportRef.current = id;
    setDetailState({ status: "loading" });

    try {
      const response = await fetch(`${SUBMISSION_DETAIL_API}?id=${encodeURIComponent(id)}`);
      if (openReportRef.current !== id) return;
      if (!response.ok) {
        setDetailState({
          status: "error",
          message: await readError(response, "Failed to load that submission."),
        });
        return;
      }

      const payload = await response.json();
      if (openReportRef.current !== id || !payload?.submission) return;
      setSubmissionDetail(payload.submission as TripReportSubmissionRow);
      setDetailState({ status: "idle" });
    } catch {
      if (openReportRef.current === id) {
        setDetailState({ status: "error", message: "Network error while loading the submission." });
      }
    }
  }, []);

  const loadCorpus = useCallback(async () => {
    await Promise.all([loadPublished(), loadSubmissionIndex()]);
  }, [loadPublished, loadSubmissionIndex]);

  useEffect(() => {
    void loadCorpus();
  }, [loadCorpus]);

  const rows = useMemo<PortalRow[]>(
    () => [
      ...corpus.reports.map(toPortalRowFromReport),
      ...corpus.submissions.map(toPortalRowFromSubmission),
    ],
    [corpus],
  );

  const visible = useMemo(
    () => filterPortalRows(rows, { bucket, query, facets, sort }),
    [rows, bucket, query, facets, sort],
  );

  const groups = useMemo(() => groupPortalRows(visible, groupBy, sort), [visible, groupBy, sort]);

  const selected = useMemo(() => {
    const row = rows.find((entry) => entry.id === selectedId) ?? null;
    if (!row || row.origin !== "published") {
      return row;
    }

    return detail && detail.id === row.id ? { ...row, fields: detail.fields } : row;
  }, [detail, rows, selectedId]);

  const selectedSubmission = useMemo(
    () =>
      selected?.origin === "submission" && submissionDetail?.id === selected.id
        ? submissionDetail
        : null,
    [selected, submissionDetail],
  );

  const stats = useMemo(
    () => load.corpus.status === "ready" && load.submissions.status === "ready" ? portalStats(rows) : null,
    [load, rows],
  );
  const editorOpen = selected !== null;

  const orderedRows = useMemo(() => groups.flatMap((group) => group.rows), [groups]);
  const queuePosition = useMemo(
    () => ({
      index: orderedRows.findIndex((row) => row.id === selectedId),
      total: orderedRows.length,
    }),
    [orderedRows, selectedId],
  );

  const [attributionDirty, setAttributionDirty] = useState(false);
  const dirty =
    selected?.origin === "published" &&
    draft !== null &&
    detail !== null &&
    detail.id === selected.id &&
    (JSON.stringify(draft) !== JSON.stringify(detail.fields) || attributionDirty);
  const openTitle = selected?.title?.trim() || "this report";
  const note = noteDraft?.id === selectedId ? noteDraft.text : "";
  const noteDirty = Boolean(note.trim());
  const changeNote = (text: string) => {
    if (selectedSubmission) setNoteDraft(text ? { id: selectedSubmission.id, text } : null);
  };
  const discardNote = () => setNoteDraft(null);
  const { guard, dialog: discardDialog } = useDirtyGuard(dirty || noteDirty, {
    ...(noteDirty ? {
      title: `Discard your private note on “${openTitle}”?`,
      description: "This note has not been recorded in the decision log. Keep editing to finish your decision.",
      onDiscard: discardNote,
    } : {
      ...DISCARD_COPY,
      title: `Discard your edits to “${openTitle}”?`,
    }),
    warnOnUnload: false,
  });
  useUnsavedWork({
    kind: "discard-only",
    because: "This change would go live. Publish it from the tool; leaving here never publishes.",
    id: "trip-report-submissions:report",
    tab: "trip-report-submissions",
    label: `Trip reports: edits to ${selected?.title?.trim() ? `"${selected.title.trim()}"` : "a published report"}`,
    dirty,
    discard: () => {
      if (detail) setDraft(detail.fields);
    },
  });

  useUnsavedWork({
    kind: "discard-only",
    because: "Only a status change in this review records the private note.",
    id: "trip-report-submissions:note",
    tab: "trip-report-submissions",
    label: `Private decision note on “${openTitle}”`,
    dirty: noteDirty,
    discard: discardNote,
  });

  const openRow = useCallback(
    (row: PortalRow) => {
      setSelectedId(row.id);
      setClaim(null);
      setFeedback(null);
      setPromotionPayload(null);
      setAssignable(null);
      setDetail(null);
      setDraft(null);
      setSubmissionDetail(null);

      if (row.origin === "published") {
        void loadReportBody(row.id);
        return;
      }

      void loadSubmissionDetail(row.id);
    },
    [loadReportBody, loadSubmissionDetail],
  );

  const selectRow = useCallback((row: PortalRow) => guard(() => openRow(row)), [guard, openRow]);

  const initialOpenedRef = useRef(false);
  const [linkedBucket, setLinkedBucket] = useState<PortalBucket | null>(null);
  useEffect(() => {
    if (!initialSubmissionId || initialOpenedRef.current) return;
    const row = rows.find((entry) => entry.id === initialSubmissionId);
    if (!row) {
      if (load.corpus.status !== "loading" && load.submissions.status !== "loading") {
        initialOpenedRef.current = true;
        setListNotice({
          tone: "warning",
          message: "The link names a trip report or submission that is not here. It may have been removed, or its list did not load. Nothing else was opened.",
        });
      }
      return;
    }
    initialOpenedRef.current = true;
    if (row.origin === "published") {
      setBucket("published");
      setLinkedBucket("published");
    } else if (bucketOf(row) !== "needs") {
      setBucket("all");
      setLinkedBucket("all");
    }
    selectRow(row);
  }, [initialSubmissionId, rows, selectRow, load.corpus.status, load.submissions.status]);

  const addressRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const base = window.location.pathname.replace(/\/dev\/(trip-report-submissions|trip-reports)(\/.*)?$/, "/dev/$1");
    if (!/\/dev\/(trip-report-submissions|trip-reports)$/.test(base)) return;
    const next = selectedId ? `${base}/${encodeURIComponent(selectedId)}` : base;
    if (addressRef.current === null && !selectedId) {
      addressRef.current = window.location.pathname;
      return;
    }
    if (window.location.pathname === next) return;
    addressRef.current = next;
    window.history.replaceState(window.history.state, "", `${next}${window.location.search}`);
  }, [selectedId]);

  const selectAdjacent = useCallback(
    (direction: -1 | 1) => {
      const { index } = queuePosition;
      const next =
        index === -1
          ? direction === 1
            ? orderedRows[0]
            : orderedRows[orderedRows.length - 1]
          : orderedRows[index + direction];
      if (next) {
        selectRow(next);
      }
    },
    [orderedRows, queuePosition, selectRow],
  );

  const dropEditor = useCallback(() => {
    openReportRef.current = null;
    setLinkedBucket(null);
    setSelectedId(null);
    setDetail(null);
    setDetailState({ status: "idle" });
    setDraft(null);
    setFeedback(null);
    setPromotionPayload(null);
    setAssignable(null);
    setSubmissionDetail(null);
  }, []);

  const closeEditor = useCallback(() => guard(dropEditor), [guard, dropEditor]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const typing = target ? /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) : false;

      if (event.key === "/" && !typing) {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (event.key === "Escape") {
        if (document.querySelector('[role="dialog"], [role="alertdialog"]')) {
          return;
        }

        if (typing) {
          target?.blur();
          return;
        }

        closeEditor();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeEditor]);

  function patchSubmission(submission: TripReportSubmissionRow) {
    if (openReportRef.current === submission.id) setSubmissionDetail(submission);
    replaceSubmission(submission);
  }

  function rememberClaim(name: string, message: string) {
    const key = /matches contributor profile "([^"]+)"/i.exec(message)?.[1];
    if (key) setClaim({ name, key });
  }

  async function saveReport(request: EditorSaveRequest) {
    if (!selected || !selected.fields || !detail || detail.id !== selected.id) {
      return;
    }

    setBusy("save");
    setFeedback(null);
    try {
      const response = await fetch(RECORD_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "save",
          id: selected.id,
          expected: selected.fields,
          expectedRevision: detail.revision,
          operationId: crypto.randomUUID(),
          updates: request.updates,
          ...(request.profileKey !== undefined ? { profile_key: request.profileKey } : {}),
          ...(request.confirmAuthorNameClaim ? { confirm_author_name_claim: true } : {}),
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const refusal = classifyRefusal(response.status, payload, "Unable to save that report.");
        if (refusal.kind === "claim") rememberClaim(request.updates.subject.name, refusal.message);
        setFeedback(saveRefusalNotice(refusal));
        return false;
      }

      const fields = payload.fields as TripReportEditableFields | undefined;
      const revision = payload.revision;
      if (!fields || typeof revision !== "string") {
        setFeedback({ tone: "danger", message: "The saved report response was incomplete." });
        return false;
      }

      setDetail({ id: selected.id, fields, revision });
      setDraft(structuredClone(fields));
      updateReports((reports) =>
        reports.map((report) =>
          report.id === selected.id
            ? {
                ...report,
                title: fields.title,
                subject: { name: fields.subject.name, trip_date: fields.subject.trip_date },
                substances: fields.substances,
                tags: fields.tags,
              }
            : report,
        ),
      );
      setFeedback({
        tone: "success",
        message: `Saved "${fields.title}". The live page at /reports/${selected.publicSlug ?? ""} shows it now.`,
      });
      void loadPublished();
      return true;
    } catch {
      setFeedback({
        tone: "danger",
        message: "The answer was lost, so the save may or may not have gone through. Save again; a save that already landed is refused as a conflict rather than made twice.",
      });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function loadLatest() {
    if (!selected || selected.origin !== "published") return;
    const id = selected.id;
    setBusy("latest");
    try {
      const response = await fetch(`${RECORD_API}?id=${encodeURIComponent(id)}`);
      const payload = await response.json().catch(() => ({}));
      const fields = payload?.report?.fields as TripReportEditableFields | undefined;
      const revision = payload?.report?.revision;
      if (!response.ok || !fields || typeof revision !== "string") {
        throw new Error(typeof payload?.error === "string" ? payload.error : "The latest version did not load. Try again.");
      }
      if (openReportRef.current !== id) return;
      setDetail({ id, fields, revision });
      setDraft(structuredClone(fields));
      setReloadToken((token) => token + 1);
      setFeedback({ tone: "info", kind: "loaded", message: "Loaded the latest version. Apply your edits again, then save." });
    } finally {
      setBusy(false);
    }
  }

  async function deleteReport() {
    if (!selected) {
      return;
    }

    setBusy("delete");
    setFeedback(null);
    try {
      const response = await fetch(RECORD_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "delete", id: selected.id }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const refusal = classifyRefusal(response.status, payload, "Unable to delete that report.");
        setFeedback({
          tone: "danger",
          kind: refusal.kind === "frozen" ? "frozen" : undefined,
          message: refusal.kind === "frozen" ? "Writes are paused, so the report was not deleted." : refusal.message,
        });
        return;
      }

      updateReports((reports) => reports.filter((report) => report.id !== selected.id));
      setListNotice({ tone: "success", message: `Deleted "${selected.title}". /reports/${selected.publicSlug ?? ""} no longer exists.` });
      dropEditor();
      void loadPublished();
    } catch {
      setFeedback({ tone: "danger", message: "Network error while deleting the report." });
    } finally {
      setBusy(false);
    }
  }

  async function changeSubmissionStatus(
    status: TripReportSubmissionStatus,
    publicReason?: string,
    action: PortalPendingAction = status,
  ): Promise<boolean> {
    if (!selectedSubmission || busy) {
      return false;
    }

    const previousStatus = selectedSubmission.status;
    setBusy(action);
    setFeedback(null);
    try {
      const result = await postSubmissionStatus(selectedSubmission.id, status, note.trim() || undefined, publicReason);
      if (!result.ok) {
        if (openReportRef.current === selectedSubmission.id) setFeedback(decisionRefusalNotice(result.refusal));
        return false;
      }
      const updated = result.submission;
      patchSubmission(updated);
      if (note) setNoteDraft((current) => current === noteDraft ? null : current);
      invalidateDevRailBadge("trip-reports");
      void loadSubmissionIndex();
      if (openReportRef.current !== updated.id) return true;
      setLastDecision(
        updated.status !== previousStatus
          ? { id: updated.id, title: updated.title, from: previousStatus, to: updated.status }
          : null,
      );
      setFeedback({ tone: "success", kind: "decision", message: STATUS_FEEDBACK[updated.status](updated.title) });
      setPromotionPayload(null);
      return true;
    } finally {
      setBusy(false);
    }
  }

  const undoTo = lastDecision ? submissionUndoTarget(lastDecision) : null;

  async function undoLastDecision() {
    if (!lastDecision || !undoTo || busy) {
      return;
    }
    const decision = lastDecision;
    setBusy("undo");
    setFeedback(null);
    try {
      const result = await postSubmissionStatus(decision.id, undoTo);
      if (!result.ok) {
        setFeedback(decisionRefusalNotice(result.refusal));
        return;
      }
      replaceSubmission(result.submission);
      if (submissionDetail?.id === result.submission.id) setSubmissionDetail(result.submission);
      setLastDecision(null);
      setFeedback({
        tone: "success",
        message: `Undone. "${result.submission.title}" is ${INTAKE_STATUS_LABEL[TRIP_REPORT_INTAKE_STATUS[result.submission.status]]} again.`,
      });
      invalidateDevRailBadge("trip-reports");
      void loadSubmissionIndex();
    } finally {
      setBusy(false);
    }
  }

  function toggleChecked(id: string) {
    setCheckedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function runBulkDecision(status: Extract<TripReportSubmissionStatus, "rejected" | "spam">, targets: PortalRow[]) {
    setBusy(status);
    setFeedback(null);
    const failures: string[] = [];
    const done = new Set<string>();
    try {
      for (const row of targets) {
        const result = await postSubmissionStatus(row.id, status);
        if (result.ok) {
          replaceSubmission(result.submission);
          if (submissionDetail?.id === result.submission.id) setSubmissionDetail(result.submission);
          done.add(row.id);
        } else {
          failures.push(`${row.title}: ${result.refusal.kind === "frozen" ? "writes are paused" : result.refusal.message}`);
        }
      }
    } finally {
      setBusy(false);
    }
    setCheckedIds((current) => new Set([...current].filter((id) => !done.has(id))));
    setLastDecision(null);
    const verb = status === "spam" ? "Marked" : "Rejected";
    const tail = status === "spam" ? " as spam" : "";
    setBulkFeedback(
      failures.length === 0
        ? { tone: "success", message: `${verb} ${done.size} ${done.size === 1 ? "submission" : "submissions"}${tail}.` }
        : { tone: "danger", message: `${verb} ${done.size} of ${targets.length}${tail}. Not changed: ${failures.join("; ")}` },
    );
    invalidateDevRailBadge("trip-reports");
    void loadSubmissionIndex();
  }

  async function runPromotion(
    publish: boolean,
    attribution: AttributionChoice,
    { quiet = false }: { quiet?: boolean } = {},
  ): Promise<DataTripReportImportPayload | null> {
    if (!selectedSubmission || busy || (publish && (noteDirty || !selectedSubmission.publish_consent))) {
      return null;
    }

    setBusy(publish ? "publish" : "preview");
    setPromotionPayload(null);
    setFeedback(null);
    try {
      const response = await fetch(`/api/trip-report-submissions/${selectedSubmission.id}/promote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publish,
          ...(attribution.profileKey.trim() ? { profile_key: attribution.profileKey.trim() } : {}),
          ...(attribution.confirmAuthorNameClaim ? { confirm_author_name_claim: true } : {}),
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (openReportRef.current !== selectedSubmission.id) {
        if (publish && response.ok) {
          invalidateDevRailBadge("trip-reports");
          void loadCorpus();
        }
        return null;
      }
      if (!response.ok) {
        const refusal = classifyRefusal(response.status, payload, "Unable to promote submission.");
        if (refusal.kind === "claim") rememberClaim(selectedSubmission.report.subject.name, refusal.message);
        setFeedback(
          refusal.kind === "claim"
            ? {
                tone: "warning",
                kind: "claim",
                title: "The byline matches a contributor",
                message: "Choose which profile to link or keep the submitted byline unlinked.",
              }
            : refusal.kind === "frozen"
              ? { tone: "danger", kind: "frozen", message: publish ? "Writes are paused, so nothing was published." : FREEZE_DECISION_COPY }
              : { tone: "danger", message: refusal.message },
        );
        return null;
      }

      const updated = payload.submission as TripReportSubmissionRow | undefined;
      if (updated?.id !== selectedSubmission.id || !payload.payload) {
        setFeedback({ tone: "danger", message: "The promotion response was incomplete." });
        return null;
      }
      if (publish) patchSubmission(updated);
      setPromotionPayload(payload.payload ?? null);
      const suggestedOwner =
        typeof payload.suggestedOwner?.email === "string" ? payload.suggestedOwner.email : null;
      const slug = typeof payload.payload?.slug === "string" ? payload.payload.slug : null;
      setAssignable(publish && suggestedOwner && slug ? { slug, email: suggestedOwner } : null);
      if (publish || !quiet) {
        setFeedback({
          tone: "success",
          kind: publish ? "published" : undefined,
          message: publish
            ? publishedNotice(selectedSubmission.title, suggestedOwner)
            : "Preview ready under Publishing. Nothing has been published yet.",
        });
      }

      if (publish) {
        setLastDecision(null);
        invalidateDevRailBadge("trip-reports");
        void loadSubmissionIndex();
        void loadPublished();
      }
      return (payload.payload as DataTripReportImportPayload | undefined) ?? null;
    } catch {
      if (openReportRef.current !== selectedSubmission.id) return null;
      setFeedback({ tone: "danger", message: "Network error while promoting the submission." });
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function assignToSuggestedOwner() {
    if (!assignable || busy) {
      return;
    }
    const target = assignable;
    setBusy("assign");
    try {
      const result = await assignReportOwner(target.slug, target.email);
      setAssignable(null);
      setFeedback({ tone: "success", message: assignedNotice(result.slug, result.ownerEmail) });
      void loadPublished();
    } catch (error) {
      setFeedback({
        tone: "danger",
        message: error instanceof Error ? error.message : "The owner was not assigned.",
      });
    } finally {
      setBusy(false);
    }
  }

  return {
    setAttributionDirty,
    claim,
    note,
    changeNote,
    clearPreview: () => {
      setPromotionPayload(null);
      if (feedback?.kind === "claim" || promotionPayload) setFeedback(null);
    },
    linkedBucket,
    listNotice,
    loadLatest,
    pending,
    reloadToken,
    setListNotice,
    assignable,
    assignToSuggestedOwner,
    bucket,
    bulkFeedback,
    busy,
    changeSubmissionStatus,
    checkedIds,
    lastDecision,
    orderedRows,
    runBulkDecision,
    setBulkFeedback,
    setCheckedIds,
    toggleChecked,
    undoLastDecision,
    undoTo,
    closeEditor,
    corpus,
    deleteReport,
    detailState,
    discardDialog,
    draft,
    editorOpen,
    facets,
    feedback,
    groupBy,
    groups,
    load,
    loadCorpus,
    loadReportBody,
    loadSubmissionDetail,
    promotionPayload,
    query,
    queuePosition,
    rows,
    runPromotion,
    saveReport,
    searchInputRef,
    selected,
    selectedId,
    selectedSubmission,
    selectAdjacent,
    selectRow,
    setBucket,
    setDraft,
    setFacets,
    setFeedback,
    setGroupBy,
    setQuery,
    setSort,
    sort,
    stats,
    visible,
  };
}

type StatusResult = { ok: true; submission: TripReportSubmissionRow } | { ok: false; refusal: WriteRefusal };

async function postSubmissionStatus(
  id: string,
  status: TripReportSubmissionStatus,
  notes?: string,
  publicReason?: string,
): Promise<StatusResult> {
  try {
    const response = await fetch(`/api/trip-report-submissions/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        ...(notes !== undefined ? { notes } : {}),
        ...(publicReason !== undefined ? { public_reason: publicReason } : {}),
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { ok: false, refusal: classifyRefusal(response.status, payload, "Unable to update submission.") };
    }
    const updated = payload.submission as TripReportSubmissionRow | undefined;
    return updated?.id === id && updated.status === status
      ? { ok: true, submission: updated }
      : { ok: false, refusal: { kind: "other", message: "The updated submission response was incomplete." } };
  } catch {
    return { ok: false, refusal: { kind: "other", message: "Network error while updating the submission." } };
  }
}

function decisionRefusalNotice(refusal: WriteRefusal): PortalNotice {
  return refusal.kind === "frozen"
    ? { tone: "danger", kind: "frozen", message: FREEZE_DECISION_COPY }
    : { tone: "danger", message: refusal.message };
}

function saveRefusalNotice(refusal: WriteRefusal): PortalNotice {
  switch (refusal.kind) {
    case "frozen":
      return { tone: "danger", kind: "frozen", message: FREEZE_SAVE_COPY };
    case "conflict":
      return {
        tone: "danger",
        kind: "conflict",
        title: "Someone saved this report after you opened it.",
        message: "Your edits are still here. Copy anything you want to keep, then load the latest version and apply them again.",
      };
    case "claim":
      return {
        tone: "warning",
        kind: "claim",
        title: "The new byline matches a contributor",
        message: "Choose a profile or keep the byline unlinked under Byline and attribution, then save again.",
      };
    default:
      return { tone: "danger", message: refusal.message };
  }
}

export function submissionUndoTarget(decision: {
  from: TripReportSubmissionStatus;
  to: TripReportSubmissionStatus;
}): TripReportSubmissionStatus | null {
  if (canTransitionTripReportSubmission(decision.to, decision.from)) return decision.from;
  return canTransitionTripReportSubmission(decision.to, "reviewing") ? "reviewing" : null;
}

export function canBulkDecide(row: PortalRow, status: "rejected" | "spam"): boolean {
  return (
    row.origin === "submission" &&
    row.status !== "published" &&
    canTransitionTripReportSubmission(row.status, status)
  );
}

const STATUS_FEEDBACK: Record<TripReportSubmissionStatus, (title: string) => string> = {
  submitted: (title) => `Released "${title}" back to New.`,
  reviewing: (title) => `You are reviewing "${title}".`,
  accepted: (title) => `Accepted "${title}". Nothing has been published.`,
  rejected: (title) => `Rejected "${title}".`,
  spam: (title) => `Marked "${title}" as spam.`,
  exported: (title) => `Published "${title}".`,
};
