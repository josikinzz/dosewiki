"use client";

import { DevToolSection } from "@/features/dev/pages/DevToolSection";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TOUCH_HALO_Y } from "@/components/ui/touchTargets";
import { DiffPreview } from "@/features/dev/components/DiffPreview";
import {
  EditorSelect,
  LoadErrorState,
  Notice,
  useConfirm,
  useDevShortcuts,
  useUnsavedWork,
  type NoticeMessage,
} from "@/features/dev/components";
import { useWriteFreeze } from "@/features/dev/components/writeFreeze";
import { buildTextChangelog } from "@/data/changelog/diff";
import { viewToPath } from "@/utils/routing";
import { useEditorReadState, useInvalidateEditorReads } from "@/hooks/useEditorRead";
import { cn } from "@/lib/utils";
import { devHref } from "@/utils/devHref";

import { useModifierKeyLabel } from "../../pages/DevCommandPalette";
import { stripDiffHeading } from "../about/aboutEditorUtils";
import { devFetch } from "../devFetch";
import { proposalSubmittedNotice } from "../proposalSubmission";
import { CopyIndexRefusal } from "../useCopyIndexOperation";
import { CopyBlockPane } from "./CopyBlockPane";
import { copyConflictNotice, LOADED_LATEST_NOTICE, proposeCopyBlock, useCopyBlockSource, useCopyBlockWrites } from "./useCopyBlockWrites";
import {
  blockCurrentText,
  buildCopyStudioBlocks,
  canResetToDefault,
  copyBlockDocument,
  copyBlockTwin,
  copyLengthGuide,
  countPlaceholders,
  countSectionBlocks,
  COPY_PREVIEW_PLACEHOLDER_VALUES,
  draftFromBlock,
  draftToText,
  filterCopyStudioBlocks,
  groupCopyStudioBlocks,
  isDraftDirty,
  openCopyProposals,
  placeholderChanges,
  resolveCopyPlaceholders,
  sectionCopyStudioGroups,
  type CopyBlockRow,
  type CopyProposalRow,
  type OpenCopyProposal,
  type CopyStudioBlock,
  type CopyStudioDraft,
} from "./copyStudioUtils";
import { SectionChoices, CopyStudioResults, IdlePane, groupLabel } from "./CopyStudioListViews";

const NO_BLOCKS: readonly CopyStudioBlock[] = [];
const NO_ROWS: CopyBlockRow[] = [];

const SIDE_BY_SIDE_QUERY = "(min-width: 1024px)";

type SaveState = "idle" | "saving";

const PANE_SHORTCUTS = [
  { keys: "Cmd+S", label: "Publish or submit the open block" },
  { keys: "/", label: "Search copy blocks" },
] as const;
const LIST_SHORTCUTS = [{ keys: "/", label: "Search copy blocks" }] as const;

const FREEZE_PUBLISH = "Writes are paused, so your changes were not published. They are still here; publish again once writes resume.";
const FREEZE_REMOVE = "Writes are paused, so the stored copy was not removed.";

type CopyStudioTabProps = {
  initialKey?: string;
  canApprove: boolean;
};

export function CopyStudioTab({ initialKey, canApprove }: CopyStudioTabProps) {
  const catalogue = useEditorReadState("copyBlocks:getEditorCatalogue", {}, "list");
  const rows = (catalogue.data as CopyBlockRow[] | undefined) ?? NO_ROWS;
  const catalogueReady = catalogue.data !== undefined;
  const invalidateEditorReads = useInvalidateEditorReads();

  const blocks = useMemo(() => buildCopyStudioBlocks(rows), [rows]);
  const groups = useMemo(() => groupCopyStudioBlocks(blocks), [blocks]);
  const sections = useMemo(() => sectionCopyStudioGroups(groups), [groups]);
  const editedCount = useMemo(() => blocks.filter((block) => block.source === "data").length, [blocks]);

  const [activeGroup, setActiveGroup] = useState<string>("");
  const [activeKey, setActiveKey] = useState<string>(initialKey ?? "");
  const [closed, setClosed] = useState(!initialKey);
  const [searchQuery, setSearchQuery] = useState("");
  const [editedOnly, setEditedOnly] = useState(false);
  const [draft, setDraft] = useState<CopyStudioDraft>({ body: "", items: [] });
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [loadedBlock, setLoadedBlock] = useState<CopyStudioBlock | null>(null);
  const [baselineRow, setBaselineRow] = useState<CopyBlockRow | null>(null);
  const [baselineRevision, setBaselineRevision] = useState(0);
  const [pendingKeys, setPendingKeys] = useState<ReadonlySet<string>>(() => new Set());
  const { publish, remove, uncertain } = useCopyBlockWrites();
  const awaitingWrite = useRef<CopyStudioBlock | null>(null);
  const replaceOnNext = useRef<{ key: string; stale: unknown } | null>(null);
  const freeze = useWriteFreeze();
  const { proposals, proposalCheck, retry } = useOpenCopyProposals(pendingKeys.size);
  const saveKeyLabel = useModifierKeyLabel("S");

  const listRef = useRef<HTMLElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const paneTitleRef = useRef<HTMLHeadingElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const focusPaneOnOpen = useRef(false);

  useEffect(() => {
    if (initialKey) return;
    if (typeof window.matchMedia !== "function" || window.matchMedia(SIDE_BY_SIDE_QUERY).matches) setClosed(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resolvedGroup = groups.some((entry) => entry.group === activeGroup)
    ? activeGroup
    : groups.find((entry) => entry.blocks.some((block) => block.key === activeKey))?.group ??
      groups[0]?.group ??
      "";
  const resolvedSection =
    sections.find((entry) => entry.groups.some((member) => member.group === resolvedGroup)) ?? null;
  const groupBlocks = groups.find((entry) => entry.group === resolvedGroup)?.blocks ?? NO_BLOCKS;

  const isSearching = searchQuery.trim().length > 0;
  const acrossGroups = isSearching || editedOnly;
  const visibleBlocks = useMemo(() => {
    const base = isSearching ? filterCopyStudioBlocks(blocks, searchQuery) : editedOnly ? blocks : groupBlocks;
    return editedOnly ? base.filter((block) => block.source === "data") : base;
  }, [blocks, groupBlocks, isSearching, searchQuery, editedOnly]);

  const activeBlock: CopyStudioBlock | null = useMemo(
    () => {
      if (closed) return null;
      if (activeKey) return blocks.find((block) => block.key === activeKey) ?? null;
      return groupBlocks[0] ?? null;
    },
    [blocks, groupBlocks, activeKey, closed],
  );
  const detailSource = useCopyBlockSource(activeBlock?.key ?? null);
  const selectedSnapshot = detailSource.data;

  useEffect(() => {
    if (!activeBlock || selectedSnapshot === undefined) return;
    const authoritative = buildCopyStudioBlocks(
      selectedSnapshot.document ? [selectedSnapshot.document] : [],
    ).find((block) => block.key === activeBlock.key);
    if (!authoritative) return;
    const replacing = replaceOnNext.current?.key === activeBlock.key && replaceOnNext.current.stale !== selectedSnapshot;
    if (replacing) {
      replaceOnNext.current = null;
      awaitingWrite.current = null;
    } else {
      if (replaceOnNext.current?.key === activeBlock.key) return;
      if (awaitingWrite.current?.key === activeBlock.key) {
        if (blockCurrentText(awaitingWrite.current) !== blockCurrentText(authoritative)) return;
        awaitingWrite.current = null;
      }
      if (loadedBlock?.key === activeBlock.key) {
        if (isDraftDirty(loadedBlock, draft)) return;
        if (blockCurrentText(loadedBlock) === blockCurrentText(authoritative)) {
          setBaselineRevision(selectedSnapshot.revision);
          return;
        }
      }
    }
    setLoadedBlock(authoritative);
    setBaselineRow(selectedSnapshot.document);
    setBaselineRevision(selectedSnapshot.revision);
    setDraft(draftFromBlock(authoritative));
    setSaveState("idle");
  }, [activeBlock, loadedBlock, draft, selectedSnapshot]);

  const urlKeyRef = useRef(initialKey ?? "");
  const openKey = activeBlock?.key ?? "";
  useEffect(() => {
    if (openKey === urlKeyRef.current) return;
    if (!openKey && !closed) return;
    urlKeyRef.current = openKey;
    window.history.replaceState(window.history.state, "", viewToPath({ type: "dev", tab: "copy-studio", slug: openKey || undefined }));
  }, [openKey, closed]);

  const missingKey = !closed && activeKey && !activeBlock && catalogueReady ? activeKey : null;

  const isDirty = loadedBlock && activeBlock && loadedBlock.key === activeBlock.key ? isDraftDirty(loadedBlock, draft) : false;
  const canReset = activeBlock ? canResetToDefault(activeBlock, draft) : false;
  const saving = saveState === "saving";
  const ready = activeBlock !== null && selectedSnapshot !== undefined && loadedBlock?.key === activeBlock.key;

  const { confirm, dialog: confirmDialog } = useConfirm();
  // ConfirmDialog restores focus to the listbox after either choice.
  const guard = useCallback((proceed: () => void) => {
    if (!isDirty || !loadedBlock) {
      proceed();
      return;
    }
    confirm({
      title: `Discard changes to “${loadedBlock.label}”?`,
      description: `This block has edits that are not ${canApprove ? "published" : "submitted"} yet. Discarding them cannot be undone. The live copy stays unchanged.`,
      cancelLabel: "Keep editing",
      confirmLabel: uncertain || saving ? undefined : "Discard changes",
      destructive: true,
      onConfirm: () => {
        if (uncertain || saving) return;
        setDraft(draftFromBlock(loadedBlock));
        proceed();
      },
    });
  }, [isDirty, loadedBlock, confirm, canApprove, uncertain, saving]);

  const enterPane = useCallback(() => {
    paneTitleRef.current?.focus({ preventScroll: true });
    if (window.matchMedia?.(SIDE_BY_SIDE_QUERY).matches) {
      paneTitleRef.current?.scrollIntoView?.({ block: "nearest" });
    } else {
      paneRef.current?.scrollIntoView?.({ block: "start" });
    }
  }, []);

  const openBlock = useCallback((key: string, enter: boolean) => {
    focusPaneOnOpen.current = enter;
    setActiveKey(key);
    setClosed(false);
    setActiveGroup("");
    setNotice(null);
  }, []);

  const selectBlock = useCallback(
    (key: string, enter: boolean) => {
      if (key === activeBlock?.key) {
        if (enter) enterPane();
        return;
      }
      guard(() => openBlock(key, enter));
    },
    [activeBlock?.key, enterPane, guard, openBlock],
  );

  const selectGroup = useCallback(
    (group: string) => {
      if (group === resolvedGroup && !acrossGroups) {
        return;
      }
      guard(() => {
        setActiveGroup(group);
        if (activeBlock) setActiveKey("");
        setSearchQuery("");
        setEditedOnly(false);
        setNotice(null);
      });
    },
    [guard, acrossGroups, resolvedGroup, activeBlock],
  );

  const backToList = () => {
    const target = listRef.current?.querySelector<HTMLElement>('[role="listbox"]') ?? searchRef.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: "nearest" });
  };

  const closePane = () =>
    guard(() => {
      setClosed(true);
      setActiveKey("");
      setNotice(null);
      requestAnimationFrame(backToList);
    });

  useEffect(() => {
    if (!openKey || !focusPaneOnOpen.current) return;
    focusPaneOnOpen.current = false;
    enterPane();
  }, [openKey, enterPane]);

  const deepLinkShown = useRef(false);
  useEffect(() => {
    if (!initialKey || deepLinkShown.current || openKey !== initialKey || !ready) return;
    deepLinkShown.current = true;
    enterPane();
  }, [initialKey, openKey, ready, enterPane]);

  const draftText = activeBlock ? draftToText(activeBlock.kind, draft) : "";
  const currentText = loadedBlock ? blockCurrentText(loadedBlock) : "";
  const placeholders = useMemo(() => countPlaceholders(draftText), [draftText]);
  const placeholderDelta = useMemo(
    () => (isDirty ? placeholderChanges(currentText, draftText) : { removed: [], added: [] }),
    [currentText, draftText, isDirty],
  );
  const previewText = useMemo(
    () => resolveCopyPlaceholders(draftText, COPY_PREVIEW_PLACEHOLDER_VALUES),
    [draftText],
  );
  const diffText = useMemo(() => {
    if (!activeBlock || !isDirty) {
      return "";
    }
    return stripDiffHeading(
      buildTextChangelog(activeBlock.label, currentText, draftText).markdown,
    );
  }, [activeBlock, currentText, draftText, isDirty]);

  const loadLatest = useCallback((key: string) => {
    replaceOnNext.current = { key, stale: selectedSnapshot };
    detailSource.reload();
    void invalidateEditorReads(["copyBlocks:getEditorCatalogue"]);
  }, [detailSource, invalidateEditorReads, selectedSnapshot]);

  const failureNotice = useCallback((error: unknown, title: string, fallback: string, frozenCopy: string, key: string): NoticeMessage => {
    if (error instanceof CopyIndexRefusal && error.conflict) {
      return copyConflictNotice(confirm, () => {
        loadLatest(key);
        setNotice(LOADED_LATEST_NOTICE);
      });
    }
    if ((error instanceof CopyIndexRefusal && error.frozen) || freeze.frozen) {
      return { tone: "danger", title, message: frozenCopy };
    }
    return { tone: "danger", title, message: error instanceof Error ? error.message : fallback };
  }, [confirm, loadLatest, freeze.frozen]);

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!activeBlock || selectedSnapshot === undefined || loadedBlock?.key !== activeBlock.key) {
      return false;
    }

    setSaveState("saving");
    setNotice(null);

    const block = copyBlockDocument(activeBlock, draft);

    try {
      if (!canApprove) {
        const { proposalId } = await proposeCopyBlock(block, baselineRow, `Update copy "${activeBlock.label}"`);
        setPendingKeys((current) => new Set(current).add(activeBlock.key));
        setDraft(draftFromBlock(loadedBlock));
        setSaveState("idle");
        setNotice(proposalSubmittedNotice(`“${activeBlock.label}”`, proposalId));
        return true;
      }

      const receipt = await publish(block, baselineRow, baselineRevision);
      const savedBlock: CopyStudioBlock = {
        ...activeBlock,
        current: { body: "body" in block ? block.body : "", items: "items" in block ? block.items : [] },
        source: "data",
      };
      setLoadedBlock(savedBlock);
      if (receipt.replayed) {
        loadLatest(activeBlock.key);
      } else {
        awaitingWrite.current = savedBlock;
        setBaselineRow({ ...block, revision: receipt.revision });
        setBaselineRevision(receipt.revision);
        detailSource.reload();
        void invalidateEditorReads(["copyBlocks:getEditorCatalogue"]);
      }

      setSaveState("idle");
      setNotice({
        tone: "success",
        message: receipt.unchanged ? "No publication was needed; this content is unchanged." : receipt.replayed ? "Your earlier publication went through. Someone may have published changes since." : `Published “${activeBlock.label}”. The public pages reading this key are live with it now.`,
      });
      return true;
    } catch (error) {
      setSaveState("idle");
      setNotice(failureNotice(
        error,
        canApprove ? "Not published" : "Submission failed",
        canApprove ? "The copy block could not be published." : "The proposal could not be submitted.",
        FREEZE_PUBLISH,
        activeBlock.key,
      ));
      return false;
    }
  }, [activeBlock, baselineRow, baselineRevision, canApprove, draft, publish, selectedSnapshot, loadedBlock, detailSource, invalidateEditorReads, loadLatest, failureNotice]);

  const requestPublish = useCallback(() => {
    if (!activeBlock || !isDirty || saving || !ready) return;
    if (!canApprove) {
      void handleSave();
      return;
    }
    confirm({
      title: `Publish “${activeBlock.label}”?`,
      description: `Every public page that reads ${activeBlock.key} changes at once. Removing it later ${activeBlock.fallback ? "restores the default wording" : "leaves this block empty"}.`,
      body: <DiffPreview diffText={diffText} maxHeight={200} />,
      confirmLabel: "Publish copy",
      onConfirm: async () => {
        await handleSave();
      },
    });
  }, [activeBlock, isDirty, saving, ready, canApprove, confirm, diffText, handleSave]);

  const shellCanSave = isDirty && !saving && ready;
  useUnsavedWork({
    id: "copy-studio",
    label: `Copy: ${activeBlock?.label ?? "open block"}`,
    dirty: isDirty,
    saveLabel: "Submit for review",
    ...(!canApprove && shellCanSave
      ? { kind: "submit-proposal" as const, submit: async () => {
          if (!(await handleSave())) {
            throw new Error(`“${activeBlock?.label ?? "This block"}” was not submitted. The reason is shown in Copy.`);
          }
        } }
      : { kind: "discard-only" as const, because: canApprove
          ? "This change would go live. Publish it from the tool; leaving here never publishes."
          : "Finish this proposal from Copy before leaving." }),
    discard: () => {
      if (loadedBlock && !uncertain && !saving) setDraft(draftFromBlock(loadedBlock));
    },
  });

  const discardDraft = () => {
    if (loadedBlock && !uncertain && !saving) setDraft(draftFromBlock(loadedBlock));
  };

  const handleResetDraft = () => {
    const fallback = activeBlock?.fallback;
    if (!activeBlock || !fallback || !ready || !canReset || uncertain || saving) return;
    const replaceDraft = () => {
      setDraft({ body: fallback.body, items: [...fallback.items] });
      setNotice({ tone: "info", message: "Default wording loaded into the draft. The site is unchanged." });
    };
    if (!isDirty) {
      replaceDraft();
      return;
    }
    confirm({
      title: `Replace your draft of “${activeBlock.label}”?`,
      description: "Loading the default wording discards your unsaved edits. This cannot be undone. The site stays unchanged.",
      confirmLabel: "Replace draft",
      cancelLabel: "Keep editing",
      destructive: true,
      onConfirm: replaceDraft,
    });
  };

  const handleRevertToDefault = useCallback(async () => {
    if (!activeBlock || activeBlock.source !== "data" || selectedSnapshot === undefined || loadedBlock?.key !== activeBlock.key) {
      return;
    }

    setSaveState("saving");
    setNotice(null);

    try {
      const receipt = await remove(activeBlock.key, baselineRow, baselineRevision);
      setBaselineRevision(receipt.revision);
      awaitingWrite.current = null; setBaselineRow(null); detailSource.reload();
      void invalidateEditorReads(["copyBlocks:getEditorCatalogue"]);

      setSaveState("idle");
      setNotice({
        tone: "success",
        message: receipt.unchanged ? "No stored copy needed removal." : receipt.replayed ? "Your earlier removal went through. Someone may have published changes since." : activeBlock.fallback ? "Stored copy removed. This block now uses the default wording." : "Stored copy removed.",
      });
    } catch (error) {
      setSaveState("idle");
      setNotice(failureNotice(error, "Revert failed", "The copy block could not be reverted.", FREEZE_REMOVE, activeBlock.key));
    }
  }, [activeBlock, baselineRow, baselineRevision, remove, selectedSnapshot, loadedBlock, detailSource, invalidateEditorReads, failureNotice]);

  const requestRemove = () => {
    if (!activeBlock) return;
    confirm({
      title: "Remove stored copy?",
      description: `${activeBlock.fallback
        ? `“${activeBlock.label}” goes back to the default wording on the public pages right away.`
        : `“${activeBlock.label}” has no default wording, so the public pages have nothing to show for it afterwards.`} The stored wording is deleted and cannot be recovered.${isDirty ? " Your unsaved edits stay in the editor." : ""}`,
      confirmLabel: "Remove stored copy",
      destructive: true,
      onConfirm: handleRevertToDefault,
    });
  };

  const paneOpen = activeBlock !== null;
  useDevShortcuts(paneOpen ? PANE_SHORTCUTS : LIST_SHORTCUTS);
  const publishRef = useRef(requestPublish);
  publishRef.current = requestPublish;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const dialogOpen = Boolean(document.querySelector('[role="dialog"], [role="alertdialog"]'));
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "s") {
        if (!paneOpen) return;
        event.preventDefault();
        if (!dialogOpen) publishRef.current();
        return;
      }
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented || dialogOpen) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paneOpen]);

  const twin = activeBlock ? copyBlockTwin(activeBlock, blocks) : null;
  const proposalFor = (key: string) => {
    const open = proposals.get(key);
    return open
      ? { href: devHref({ type: "dev", tab: "queue", slug: encodeURIComponent(open.id) }), number: open.id.slice(-6), mine: open.mine, by: open.by }
      : null;
  };
  const placeOf = (block: CopyStudioBlock) => {
    const section = sections.find((entry) => entry.groups.some((member) => member.group === block.group))?.section;
    return section && section !== block.group ? `${section} / ${block.group}` : block.group;
  };
  const listHeading = isSearching
    ? `${visibleBlocks.length} ${visibleBlocks.length === 1 ? "match" : "matches"}${editedOnly ? " among edited blocks" : " in every section"}`
    : editedOnly
      ? `${visibleBlocks.length} edited ${visibleBlocks.length === 1 ? "block" : "blocks"} in every section`
      : `${groupBlocks.length} in ${resolvedGroup}`;

  return (
    <div className="space-y-8">
      <DevToolSection
        tool="copy-studio"
        description="Find and edit page introductions, notices, empty states and search descriptions."
      >
        {missingKey ? (
          <Notice
            tone="warning"
            title="Copy block not found"
            message={<span className="wrap-anywhere">No block has the key “{missingKey}”. Check the spelling or choose a block below.</span>}
            actions={
              <>
                <Button type="button" size="sm" variant="outline" onClick={() => {
                  setEditedOnly(false);
                  setSearchQuery(missingKey);
                  requestAnimationFrame(() => {
                    searchRef.current?.focus();
                    searchRef.current?.select();
                  });
                }}>
                  Search for this key
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => {
                  setSearchQuery("");
                  setEditedOnly(false);
                  closePane();
                }}>
                  Browse blocks
                </Button>
              </>
            }
          />
        ) : null}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(19rem,23rem)_minmax(0,1fr)] lg:items-start xl:gap-8">
          <section
            ref={listRef}
            aria-labelledby="copy-list-heading"
            className="min-w-0 scroll-mt-24 space-y-3 lg:[@media(min-height:40rem)]:sticky lg:top-24"
          >
            <div className="flex items-baseline justify-between gap-3">
              <h3 id="copy-list-heading" className="type-meta-label theme-text-muted">
                Blocks
              </h3>
              <p className="theme-text-muted text-xs tabular-nums" aria-live="polite">
                {catalogueReady ? `${blocks.length} blocks, ${editedCount} edited` : catalogue.error ? `${blocks.length} blocks, edits unknown` : "Checking which are edited"}
              </p>
            </div>

            {catalogue.error ? (
              <LoadErrorState
                what="which blocks are edited"
                message={catalogue.error}
                onRetry={catalogue.retry}
                busy={catalogue.fetching}
                secondary={<span className="theme-text-muted text-xs">Meanwhile every block is listed with its default, and opening one still loads what is live.</span>}
              />
            ) : null}
            {proposalCheck === "retrying" ? (
              <Notice placement="inline" tone="loading" message="Checking pending proposals…" />
            ) : proposalCheck === "failed" ? (
              <Notice
                placement="inline"
                tone="danger"
                message="Couldn’t check pending proposals."
                actions={<Button type="button" size="sm" variant="outline" onClick={retry}>Retry proposal check</Button>}
              />
            ) : null}

            <SectionChoices
              sections={sections.map((entry) => ({ value: entry.section, count: countSectionBlocks(entry) }))}
              value={acrossGroups ? "" : resolvedSection?.section ?? ""}
              onChange={(section) => {
                const first = sections.find((entry) => entry.section === section)?.groups[0];
                if (first) selectGroup(first.group);
              }}
            />

            {resolvedSection && resolvedSection.groups.length > 1 ? (
              <div className="flex items-center gap-2 text-sm">
                <label htmlFor="copy-group" className="theme-text-muted shrink-0">Group</label>
                <EditorSelect
                  id="copy-group"
                  selectSize="sm"
                  value={resolvedGroup}
                  onChange={(event) => selectGroup(event.target.value)}
                  className="min-w-0 flex-1"
                  options={resolvedSection.groups.map((entry) => ({
                    value: entry.group,
                    label: `${groupLabel(entry.group, resolvedSection.section)} (${entry.blocks.length})`,
                  }))}
                />
              </div>
            ) : null}

            <div className="relative">
              <Icon icon="lucide:search" size={16} className="theme-text-faint pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                ref={searchRef}
                type="search"
                aria-label="Search"
                aria-description="Searches keys, labels and available wording across every group, including defaults for edited blocks."
                aria-keyshortcuts="/"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && searchQuery) {
                    event.preventDefault();
                    setSearchQuery("");
                  }
                }}
                placeholder="Key, label or words on the page"
                className="pl-9 pr-9 text-[16px] md:text-sm"
              />
              {searchQuery ? null : (
                <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 [@media(pointer:coarse)]:hidden">
                  <kbd className="theme-dev-kbd">/</kbd>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="theme-text-muted text-xs tabular-nums" aria-live="polite">{listHeading}</p>
              <div className="flex items-center gap-1">
                {acrossGroups ? (
                  <Button
                    type="button"
                    variant="link"
                    size="auto"
                    className={cn("text-xs", TOUCH_HALO_Y)}
                    onClick={() => {
                      setSearchQuery("");
                      setEditedOnly(false);
                    }}
                  >
                    Back to {resolvedGroup}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="secondary" shape="pill" selected={editedOnly}
                  size="pill"
                  aria-pressed={editedOnly}
                  disabled={!catalogueReady}
                  onClick={() => setEditedOnly((on) => !on)}
                  className="h-7 px-2.5 text-xs"
                >
                  Edited only
                  {catalogueReady ? <span className="tabular-nums opacity-80"><span className="sr-only">, </span>{editedCount}</span> : null}
                </Button>
              </div>
            </div>

            <CopyStudioResults
              blocks={visibleBlocks}
              selectedKey={activeBlock?.key ?? null}
              onSelect={selectBlock}
              dirty={isDirty}
              isPending={(key) => pendingKeys.has(key) || proposals.has(key)}
              query={searchQuery.trim()}
              editedOnly={editedOnly}
              placeOf={acrossGroups ? placeOf : undefined}
              onClear={() => {
                setSearchQuery("");
                searchRef.current?.focus();
              }}
            />
            {visibleBlocks.length > 0 ? (
              <p className="theme-text-faint hidden text-xs [@media(pointer:fine)]:block">
                <kbd className="theme-dev-kbd">↑</kbd> <kbd className="theme-dev-kbd">↓</kbd> move, <kbd className="theme-dev-kbd">Enter</kbd> open, <kbd className="theme-dev-kbd">/</kbd> search, <kbd className="theme-dev-kbd">?</kbd> every key
              </p>
            ) : null}
          </section>

          <section
            ref={paneRef}
            aria-label={activeBlock ? `Block: ${activeBlock.label}` : "Block"}
            className={cn("scroll-mt-24 min-w-0", !activeBlock && "hidden lg:block")}
          >
            {activeBlock ? (
              <CopyBlockPane
                key={activeBlock.key}
                block={activeBlock}
                place={placeOf(activeBlock)}
                draft={draft}
                onChange={setDraft}
                dirty={isDirty}
                canApprove={canApprove}
                pending={pendingKeys.has(activeBlock.key) || proposals.has(activeBlock.key)}
                proposal={proposalFor(activeBlock.key)}
                storedBy={canApprove ? activeBlock.updatedBy ?? null : null}
                lengthGuide={copyLengthGuide(activeBlock)}
                saving={saving}
                uncertain={uncertain}
                loading={!ready}
                loadError={detailSource.error}
                onRetryLoad={detailSource.reload}
                locked={uncertain || saving || !ready}
                notice={notice}
                onDismissNotice={() => setNotice(null)}
                onPublish={requestPublish}
                onDiscard={discardDraft}
                canReset={canReset}
                onLoadDefault={handleResetDraft}
                onRemove={requestRemove}
                twin={twin}
                onOpenTwin={(key) => selectBlock(key, true)}
                onClose={closePane}
                onBackToList={backToList}
                titleRef={paneTitleRef}
                placeholders={placeholders}
                placeholderDelta={placeholderDelta}
                previewText={previewText}
                diffText={diffText}
                saveKeyLabel={saveKeyLabel}
              />
            ) : (
              <IdlePane canApprove={canApprove} />
            )}
          </section>
        </div>
      </DevToolSection>
      {confirmDialog}
    </div>
  );
}

function isProposal(row: unknown): row is CopyProposalRow {
  if (!row || typeof row !== "object") return false;
  const proposal = row as Partial<CopyProposalRow>;
  return typeof proposal._id === "string" && typeof proposal.status === "string" &&
    (proposal.createdAt === undefined || typeof proposal.createdAt === "string") &&
    (proposal.proposerName === undefined || typeof proposal.proposerName === "string") &&
    (proposal.isAuthor === undefined || typeof proposal.isAuthor === "boolean") &&
    Array.isArray(proposal.targets) && proposal.targets.every((target) =>
      typeof target?.kind === "string" && typeof target.key === "string");
}

function useOpenCopyProposals(submitted: number) {
  const [proposals, setProposals] = useState<ReadonlyMap<string, OpenCopyProposal>>(() => new Map());
  const [proposalCheck, setProposalCheck] = useState<"idle" | "retrying" | "failed">("idle");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const failure = "Couldn’t check pending proposals.";
    void devFetch("/api/dev/proposals", {
      cache: "no-store", credentials: "same-origin", signal, messages: { network: failure, failure },
    }).then((payload) => {
      if (signal.aborted) return;
      if (!Array.isArray(payload.proposals) || !payload.proposals.every(isProposal)) throw new Error(failure);
      setProposals(openCopyProposals(payload.proposals));
      setProposalCheck("idle");
    }).catch(() => {
      if (!signal.aborted) setProposalCheck("failed");
    });
    return () => controller.abort();
  }, [submitted, attempt]);
  const retry = () => {
    setProposalCheck("retrying");
    setAttempt((current) => current + 1);
  };
  return { proposals, proposalCheck, retry };
}
