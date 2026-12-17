"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";

import type { NormalizedUserProfile } from "@/data/userProfiles";
import type { EditorActionStatusState, NoticeMessage } from "@/features/dev/components";
import { viewToPath } from "@/utils/routing";
import {
  findContributorProfileByKeyOrAlias,
  normalizeProfileKey,
} from "@server/contributorProfileIdentity";

import { devFetch } from "../devFetch";
import type { OrderablePanelItem } from "./OrderingPanel";
import {
  browserAvatarFileAdapter,
  createAvatarPreviewSession,
  createAvatarUploadPayload,
  formatFileSize,
  validateAvatarFile,
} from "./avatarUploadModel";
import {
  buildContributorPatch,
  buildOwnContributorPatch,
  filterContributors,
  isContributorFormDirty,
  ordersEqual,
  sortReports,
  sortWorks,
  toContributorForm,
  type ContributorFormState,
  type ContributorReport,
  type ContributorWork,
  type EditorContributorProfile,
} from "./contributorsModel";
import {
  ProfileWriteError,
  canWriteContributorProfile,
  classifyWriteFailure,
  profileSaveSummary,
  retainLaterEdits,
  type WriteFailureKind,
} from "./profileEditModel";

export type ContributorScope = "all" | "me";

export type ContributorsControllerOptions = {
  profiles: readonly NormalizedUserProfile[];
  canEdit: boolean;
  canApprove: boolean;
  sessionProfileKey: string;
  viewerEmail?: string | null;
  initialScope?: string;
  initialKey?: string;
  contextualKey?: string;
  explicitSelection?: boolean;
  startClosed?: boolean;
};

export type ContributorSaveState = EditorActionStatusState | "idle";

export type ContributorWriteNotice = NoticeMessage & { failure?: WriteFailureKind };

type ContributorDetail = {
  profile: EditorContributorProfile;
  works: ContributorWork[];
  reports: ContributorReport[];
};

type OrderKind = "works" | "reports";

type Publication = {
  body: string;
  summary: ReturnType<typeof profileSaveSummary>;
  form: ContributorFormState;
  avatarFile: File | null;
  avatarRemoved: boolean;
};

const FROZEN_PROFILE = "Writes are paused, so your changes were not published. They are still here; save again once writes resume.";
const FROZEN_ORDER = "Writes are paused, so the order was not saved. It is still here; save again once writes resume.";

function workMeta(work: ContributorWork): string {
  return [work.role, work.type, work.effectSlug ?? "", work.createdAt?.slice(0, 10) ?? ""]
    .filter(Boolean)
    .join(" · ");
}

function reportMeta(report: ContributorReport): string {
  return [report.authorName, report.tripDate ?? "", report.featured ? "featured" : ""]
    .filter(Boolean)
    .join(" · ");
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function useContributorsController({
  profiles,
  canEdit,
  canApprove,
  sessionProfileKey,
  viewerEmail,
  initialScope,
  initialKey,
  contextualKey,
  explicitSelection = false,
  startClosed = false,
}: ContributorsControllerOptions) {
  const routeScope: ContributorScope = initialScope === "me" ? "me" : "all";
  const [chosenScope, setChosenScope] = useState<ContributorScope>(routeScope);
  const scope: ContributorScope = canEdit ? chosenScope : "me";
  const [search, setSearch] = useState("");
  const [selectedKey, setSelectedKey] = useState(() => (canEdit && initialKey ? normalizeProfileKey(initialKey) : ""));
  const [closed, setClosed] = useState(startClosed && !initialKey);
  const [detail, setDetail] = useState<ContributorDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [form, setForm] = useState<ContributorFormState | null>(null);
  const [aliasDraft, setAliasDraft] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [avatarRemoved, setAvatarRemoved] = useState(false);
  const [profileSaveState, setProfileSaveState] = useState<ContributorSaveState>("idle");
  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [profileNotice, setProfileNotice] = useState<ContributorWriteNotice | null>(null);
  const [avatarNotice, setAvatarNotice] = useState<NoticeMessage | null>(null);
  const [orderNotices, setOrderNotices] = useState<Record<OrderKind, ContributorWriteNotice | null>>({ works: null, reports: null });
  const [dangerNotice, setDangerNotice] = useState<NoticeMessage | null>(null);
  const [workOrder, setWorkOrder] = useState<string[]>([]);
  const [reportOrder, setReportOrder] = useState<string[]>([]);
  const [workSaveState, setWorkSaveState] = useState<ContributorSaveState>("idle");
  const [reportSaveState, setReportSaveState] = useState<ContributorSaveState>("idle");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingPublication, setPendingPublication] = useState<Publication | null>(null);
  const completedPublication = useRef<Publication | null>(null);
  const afterLoad = useRef<{ where: "profile" | OrderKind; message: string } | null>(null);
  const refreshParts = useRef<Set<"profile" | OrderKind> | null>(null);
  const loadedKey = useRef<string | null>(null);
  const reloadParts = useCallback((...parts: Array<"profile" | OrderKind>) => {
    refreshParts.current = new Set(parts);
    setReloadToken((token) => token + 1);
  }, []);

  const directory = useMemo(
    () => [...profiles].sort((left, right) => left.displayName.localeCompare(right.displayName)),
    [profiles],
  );
  const selfKey = useMemo(
    () =>
      findContributorProfileByKeyOrAlias(directory, sessionProfileKey)?.key ??
      normalizeProfileKey(sessionProfileKey),
    [directory, sessionProfileKey],
  );
  const visibleProfiles = useMemo(
    () =>
      scope === "me"
        ? directory.filter((profile) => profile.key === selfKey)
        : filterContributors(directory, search),
    [directory, scope, search, selfKey],
  );
  const selectedEntryKey = useMemo(
    () => (selectedKey ? findContributorProfileByKeyOrAlias(directory, selectedKey)?.key ?? "" : ""),
    [directory, selectedKey],
  );
  const resolvedKey = useMemo(() => {
    if (contextualKey) return contextualKey;
    if (scope === "me") return selfKey;
    if (selectedEntryKey) return selectedEntryKey;
    if (explicitSelection || closed) return "";
    return directory[0]?.key ?? "";
  }, [closed, contextualKey, directory, explicitSelection, scope, selectedEntryKey, selfKey]);

  const deepLinkChecked = useRef(!initialKey);
  useEffect(() => {
    if (deepLinkChecked.current || directory.length === 0 || !initialKey) return;
    deepLinkChecked.current = true;
    if (selectedEntryKey) return;
    setSelectedKey("");
    setNotice({
      tone: "warning",
      title: `No profile answers to "${initialKey}".`,
      message: "It may have been merged or deleted, or the address may be mistyped. Search the list instead.",
    });
  }, [directory.length, initialKey, selectedEntryKey]);

  const addressedKey = scope === "all" ? selectedEntryKey : "";
  const addressRef = useRef({ scope: routeScope, key: initialKey ? normalizeProfileKey(initialKey) : "" });
  useEffect(() => {
    if (contextualKey || explicitSelection || !canEdit) return;
    if (initialKey && !deepLinkChecked.current) return;
    const current = addressRef.current;
    if (scope === current.scope && addressedKey === current.key) return;
    addressRef.current = { scope, key: addressedKey };
    window.history.replaceState(
      window.history.state,
      "",
      viewToPath({
        type: "dev",
        tab: "contributors",
        slug: addressedKey || undefined,
        filter: scope === "all" ? undefined : scope,
      }),
    );
  }, [addressedKey, canEdit, contextualKey, explicitSelection, initialKey, scope]);

  useEffect(() => {
    if (loadedKey.current !== normalizeProfileKey(resolvedKey)) {
      loadedKey.current = null;
      refreshParts.current = null;
      afterLoad.current = null;
      completedPublication.current = null;
      setPendingPublication(null);
      setDetail(null);
      setForm(null);
    }
    if (!resolvedKey) {
      setIsDetailLoading(false);
      setDetailError(null);
      return;
    }

    let cancelled = false;
    setIsDetailLoading(true);
    setDetailError(null);
    void (async () => {
      try {
        const response = await fetch(
          `/api/dev/contributor-profile?key=${encodeURIComponent(resolvedKey)}${contextualKey ? "&contextual=true" : ""}`,
        );
        const payload = (await readJson(response)) as {
          error?: string;
          profile?: EditorContributorProfile;
          works?: ContributorWork[];
          reports?: ContributorReport[];
        };
        if (!response.ok || !payload.profile || payload.profile.key !== normalizeProfileKey(resolvedKey)) {
          throw new Error(payload.error ?? "That contributor could not be loaded.");
        }
        if (cancelled) return;
        const loaded: EditorContributorProfile = {
          ...payload.profile,
          aliases: payload.profile.aliases ?? [],
          links: payload.profile.links ?? [],
          replicationOrder: payload.profile.replicationOrder ?? [],
          reportOrder: payload.profile.reportOrder ?? [],
        };

        const parts = loadedKey.current === loaded.key ? refreshParts.current : null;
        refreshParts.current = null;
        loadedKey.current = loaded.key;
        const resets = (part: "profile" | OrderKind) => parts === null || parts.has(part);

        setDetail({
          profile: loaded,
          works: sortWorks(payload.works ?? []),
          reports: sortReports(payload.reports ?? []),
        });
        if (resets("profile")) {
          const completed = completedPublication.current;
          completedPublication.current = null;
          setPendingPublication(null);
          const saved = toContributorForm(loaded);
          setForm((current) => completed && current ? retainLaterEdits(saved, completed.form, current) : saved);
          setAvatarFile((file) => completed && file !== completed.avatarFile ? file : null);
          setAvatarRemoved((removed) => Boolean(completed && removed && !completed.avatarRemoved));
          if (!completed) setAliasDraft("");
          setProfileSaveState("idle");
        }
        if (resets("works")) {
          setWorkOrder([...loaded.replicationOrder]);
          setWorkSaveState("idle");
        }
        if (resets("reports")) {
          setReportOrder([...loaded.reportOrder]);
          setReportSaveState("idle");
        }
        const next = afterLoad.current;
        afterLoad.current = null;
        if (next?.where === "profile") setProfileNotice({ tone: "info", message: next.message });
        else if (next) setOrderNotices((current) => ({ ...current, [next.where]: { tone: "info", message: next.message } }));
      } catch (error) {
        if (!cancelled) {
          afterLoad.current = null;
          setDetailError(
            error instanceof Error ? error.message : "That contributor could not be loaded.",
          );
        }
      } finally {
        if (!cancelled) setIsDetailLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contextualKey, reloadToken, resolvedKey]);

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreviewUrl(null);
      return;
    }
    const preview = createAvatarPreviewSession(avatarFile, browserAvatarFileAdapter);
    setAvatarPreviewUrl(preview.source);
    return preview.dispose;
  }, [avatarFile]);

  const updateForm = useCallback((patch: Partial<ContributorFormState>) => {
    setForm((previous) => (previous ? { ...previous, ...patch } : previous));
    if (patch.avatarUrl) setAvatarRemoved(false);
    setProfileSaveState("idle");
  }, []);

  const handleAvatarFileChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!file) return;
    const validation = validateAvatarFile(file);
    if (validation.ok === false) {
      setAvatarNotice({
        tone: "danger",
        title: `${file.name} was not used`,
        message: validation.message,
      });
      return;
    }
    setAvatarFile(file);
    setAvatarRemoved(false);
    setProfileSaveState("idle");
    setAvatarNotice({
      tone: "info",
      message: `${file.name} (${formatFileSize(file.size)}) is ready. Save the profile to publish it.`,
    });
  }, []);

  const clearAvatarFile = useCallback(() => {
    setAvatarFile(null);
    setAvatarNotice(null);
  }, []);

  const removeAvatar = useCallback(() => {
    setAvatarFile(null);
    setAvatarRemoved(true);
    setAvatarNotice(null);
    setForm((previous) => previous ? { ...previous, avatarUrl: "" } : previous);
    setProfileSaveState("idle");
  }, []);

  const saveProfile = useCallback(async (retry = Boolean(contextualKey && pendingPublication)) => {
    if (!detail || !form || profileSaveState === "saving" || isDetailLoading) return;
    if (retry !== Boolean(pendingPublication) || (pendingPublication && pendingPublication.summary.key !== detail.profile.key)) return;
    let publication = pendingPublication;
    setProfileSaveState("saving");
    setProfileNotice(null);
    try {
      if (!publication) {
        const avatarUpload = avatarFile
          ? await createAvatarUploadPayload(avatarFile, browserAvatarFileAdapter)
          : undefined;
        publication = {
          form,
          avatarFile,
          avatarRemoved,
          summary: profileSaveSummary(detail.profile, form, { picked: Boolean(avatarFile), removed: avatarRemoved }),
          body: JSON.stringify({
            key: detail.profile.key,
            expectedUpdatedAt: detail.profile.updatedAt ?? null,
            operationId: crypto.randomUUID(),
            ...(canEdit && !contextualKey ? buildContributorPatch(form, { canApprove }) : buildOwnContributorPatch(form)),
            avatarUrl: avatarUpload ? undefined : avatarRemoved ? null :
              form.avatarUrl === (detail.profile.avatarUrl ?? "") ? undefined : (form.avatarUrl.trim() || null),
            ...(avatarUpload ? { avatarUpload } : {}),
          }),
        };
      }
      if (loadedKey.current !== publication.summary.key) return;
      const payload = await devFetch("/api/dev/contributor-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: publication.body,
        messages: { network: "The save did not get an answer.", failure: "The profile could not be saved." },
        onError: (status, _, message) => new ProfileWriteError(message, status),
      });
      if (loadedKey.current !== publication.summary.key) return;
      if (payload.ok !== true) throw new ProfileWriteError("The save was not confirmed.", 0);
      setPendingPublication(null);
      completedPublication.current = publication;
      setProfileSaveState("saved");
      if (avatarFile === publication.avatarFile) setAvatarNotice(null);
      setProfileNotice({
        tone: "success",
        message: retry
          ? `Confirmed the original save for ${publication.summary.name}. Any later edits are still here and unpublished.`
          : `Saved ${publication.summary.name}. The public contributor page shows it now.`,
      });
      reloadParts("profile");
    } catch (error) {
      if (loadedKey.current !== detail.profile.key) return;
      setProfileSaveState("error");
      const message = error instanceof Error ? error.message : "The profile could not be saved.";
      const failure = publication ? classifyWriteFailure(error instanceof ProfileWriteError ? error.status : 0, message) : "refused";
      // A refused retry may not have reached the operation receipt lookup.
      const unresolved = failure === "uncertain" || (retry && failure !== "conflict");
      setPendingPublication(unresolved ? publication : null);
      setProfileNotice(
        failure === "conflict"
          ? {
              tone: "danger",
              failure,
              title: "Someone saved this profile after you opened it.",
              message: "Your edits are still here. Note what you changed, then load the latest version and apply them again.",
            }
          : failure === "frozen"
            ? { tone: "danger", failure, message: retry ? "Writes are paused. Retry when writes resume." : FROZEN_PROFILE }
            : failure === "uncertain"
              ? {
                  tone: "danger",
                  failure,
                  title: "The save may not have gone through.",
                  message,
                }
              : { tone: "danger", failure, title: "Not saved", message },
      );
    }
  }, [avatarFile, avatarRemoved, canApprove, canEdit, contextualKey, detail, form, isDetailLoading, pendingPublication, profileSaveState, reloadParts]);

  const saveOrdering = useCallback(
    async (which: OrderKind) => {
      if (!detail) return;
      const setState = which === "works" ? setWorkSaveState : setReportSaveState;
      const setOrderNotice = (next: ContributorWriteNotice | null) =>
        setOrderNotices((current) => ({ ...current, [which]: next }));
      setState("saving");
      setOrderNotice(null);
      try {
        let response: Response;
        try {
          response = await fetch("/api/dev/contributor-profile/ordering", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              key: detail.profile.key,
              expectedRevision: detail.profile.orderingRevision,
              ...(which === "works" ? { replicationOrder: workOrder } : { reportOrder }),
            }),
          });
        } catch {
          throw new ProfileWriteError("The save did not get an answer. Try again.", 0);
        }
        const payload = (await readJson(response)) as {
          error?: string;
          prunedReplicationSlugs?: string[];
          prunedReportSlugs?: string[];
        };
        if (!response.ok) throw new ProfileWriteError(payload.error ?? "The order could not be saved.", response.status);
        const pruned =
          which === "works"
            ? (payload.prunedReplicationSlugs ?? [])
            : (payload.prunedReportSlugs ?? []);
        setState("saved");
        setOrderNotice({
          tone: pruned.length > 0 ? "warning" : "success",
          message:
            pruned.length > 0
              ? `Order saved. Dropped ${pruned.length} ${pruned.length === 1 ? "position whose item no longer exists" : "positions whose items no longer exist"}: ${pruned.join(", ")}.`
              : "Order saved. The contributor page shows it now.",
        });
        reloadParts(which);
      } catch (error) {
        setState("error");
        const message = error instanceof Error ? error.message : "The order could not be saved.";
        const failure = classifyWriteFailure(error instanceof ProfileWriteError ? error.status : 0, message);
        setOrderNotice(
          failure === "conflict"
            ? {
                tone: "danger",
                failure,
                title: "This list changed after you opened it.",
                message: "Your order is still here. Load the stored order, then arrange it again.",
              }
            : failure === "frozen"
              ? { tone: "danger", failure, message: FROZEN_ORDER }
              : { tone: "danger", failure, title: "Order not saved", message },
        );
      }
    },
    [detail, reloadParts, reportOrder, workOrder],
  );

  const workItems: OrderablePanelItem[] = useMemo(
    () =>
      (detail?.works ?? []).map((work) => ({
        slug: work.slug,
        title: work.title || work.slug,
        meta: workMeta(work),
      })),
    [detail?.works],
  );
  const reportItems: OrderablePanelItem[] = useMemo(
    () =>
      (detail?.reports ?? []).map((report) => ({
        slug: report.slug,
        title: report.title || report.slug,
        meta: reportMeta(report),
      })),
    [detail?.reports],
  );
  const knownAuthorNames = useMemo(
    () =>
      Array.from(
        new Set((detail?.reports ?? []).map((report) => report.authorName).filter(Boolean)),
      ),
    [detail?.reports],
  );
  const isProfileDirty =
    detail && form ? isContributorFormDirty(detail.profile, form, avatarFile !== null || avatarRemoved) : false;
  const isWorkOrderDirty = detail !== null && !ordersEqual(workOrder, detail.profile.replicationOrder);
  const isReportOrderDirty = detail !== null && !ordersEqual(reportOrder, detail.profile.reportOrder);
  const hasUnsavedChanges = isProfileDirty || isWorkOrderDirty || isReportOrderDirty || Boolean(pendingPublication);
  // Keep the auto-opened person even if a directory refresh changes the first row.
  useEffect(() => {
    if (hasUnsavedChanges && !selectedKey && scope === "all" && detail?.profile.key === resolvedKey) {
      setSelectedKey(resolvedKey);
    }
  }, [detail, hasUnsavedChanges, resolvedKey, scope, selectedKey]);

  const canWrite = detail
    ? contextualKey !== undefined || !canEdit || canWriteContributorProfile({ canApprove, viewerEmail, profile: detail.profile })
    : true;

  const clearResults = useCallback(() => {
    setNotice(null);
    setProfileNotice(null);
    setAvatarNotice(null);
    setOrderNotices({ works: null, reports: null });
    setDangerNotice(null);
  }, []);
  const selectProfile = useCallback((key: string) => {
    setSelectedKey(key);
    setClosed(false);
    clearResults();
  }, [clearResults]);
  const closeProfile = useCallback(() => {
    setSelectedKey("");
    setClosed(true);
    clearResults();
  }, [clearResults]);
  const changeScope = useCallback((next: ContributorScope) => {
    setChosenScope(next);
    setClosed(false);
    clearResults();
  }, [clearResults]);
  const retryDetail = useCallback(() => {
    setReloadToken((token) => token + 1);
  }, []);
  const loadLatest = useCallback((where: "profile" | OrderKind) => {
    afterLoad.current = {
      where,
      message:
        where === "profile"
          ? "Loaded the latest version. Apply your edits again, then save."
          : "Loaded the stored order. Arrange it again, then save.",
    };
    reloadParts(where);
  }, [reloadParts]);
  const discardProfile = useCallback(() => {
    if (!detail) return;
    setForm(toContributorForm(detail.profile));
    setAvatarFile(null);
    setAvatarRemoved(false);
    setAvatarNotice(null);
    setProfileSaveState("idle");
    setPendingPublication(null);
    setProfileNotice(null);
  }, [detail]);
  const changeWorkOrder = useCallback((next: string[]) => {
    setWorkOrder(next);
    setWorkSaveState("idle");
  }, []);
  const changeReportOrder = useCallback((next: string[]) => {
    setReportOrder(next);
    setReportSaveState("idle");
  }, []);
  const resetWorkOrder = useCallback(() => {
    if (!detail) return;
    setWorkOrder([...detail.profile.replicationOrder]);
    setWorkSaveState("idle");
  }, [detail]);
  const resetReportOrder = useCallback(() => {
    if (!detail) return;
    setReportOrder([...detail.profile.reportOrder]);
    setReportSaveState("idle");
  }, [detail]);
  const completeDangerOperation = useCallback((message: string, where: "list" | "zone" = "list") => {
    if (where === "zone") setDangerNotice({ tone: "success", message });
    else setNotice({ tone: "success", message });
    setReloadToken((token) => token + 1);
  }, []);
  const removeSelectedProfile = useCallback((nextKey?: string) => {
    const next = nextKey && !explicitSelection ? nextKey : "";
    setSelectedKey(next);
    setClosed(!next);
    setDetail(null);
    setForm(null);
  }, [explicitSelection]);

  return {
    canEdit,
    canApprove,
    canWrite,
    scope,
    setScope: changeScope,
    search,
    setSearch,
    directory,
    visibleProfiles,
    resolvedKey,
    selectedKey,
    selfKey,
    selectProfile,
    closeProfile,
    detail,
    detailError,
    isDetailLoading,
    retryDetail,
    loadLatest,
    form,
    updateForm,
    aliasDraft,
    setAliasDraft,
    avatarFile,
    setAvatarFile,
    clearAvatarFile,
    avatarPreviewUrl,
    avatarRemoved,
    removeAvatar,
    fileInputRef,
    handleAvatarFileChange,
    avatarNotice,
    dismissAvatarNotice: () => setAvatarNotice(null),
    profileSaveState,
    saveProfile,
    publicationUncertain: Boolean(pendingPublication),
    pendingSummary: pendingPublication?.summary,
    discardProfile,
    notice: contextualKey ? (profileNotice ?? avatarNotice ?? notice) : notice,
    dismissNotice: () => setNotice(null),
    profileNotice,
    dismissProfileNotice: () => setProfileNotice(null),
    orderNotices,
    dismissOrderNotice: (which: OrderKind) => setOrderNotices((current) => ({ ...current, [which]: null })),
    dangerNotice,
    dismissDangerNotice: () => setDangerNotice(null),
    workOrder,
    workItems,
    workSaveState,
    changeWorkOrder,
    resetWorkOrder,
    reportOrder,
    reportItems,
    reportSaveState,
    changeReportOrder,
    resetReportOrder,
    saveOrdering,
    knownAuthorNames,
    isProfileDirty,
    isWorkOrderDirty,
    isReportOrderDirty,
    hasUnsavedChanges,
    completeDangerOperation,
    removeSelectedProfile,
  };
}

export type ContributorsController = ReturnType<typeof useContributorsController>;
