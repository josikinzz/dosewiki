"use client";

import { DevToolSection } from "@/features/dev/pages/DevToolSection";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Icon, type IconName } from "@/components/common/Icon";
import { PublicSegmentedTabs, type PublicSegmentedTabItem } from "@/components/layout/PublicSegmentedTabs";
import { SUBSTANCE_INDEX_ALL_COLUMN_LAYOUT } from "@/components/pages/substanceIndexAllLayout";
import {
  SUBSTANCE_INDEX_ICON,
  buildSubstanceIndexTabItems,
  orderCategoriesForAllTab,
  resolveSubstanceIndexSuperTabs,
} from "@/components/pages/substanceIndexTabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TOUCH_HALO_Y } from "@/components/ui/touchTargets";
import { useLibrary } from "@/data/SubstanceIndexProvider";
import {
  EditorField,
  EditorSelect,
  useConfirm,
  useDevShortcuts,
  type DevShortcut,
} from "@/features/dev/components";
import { cn } from "@/lib/utils";
import { slugify } from "@/utils/slug";
import { useDevMode } from "../../context/DevModeContext";
import { useModifierKeyLabel } from "../../pages/DevCommandPalette";
import { CappedList } from "../home/homeParts";
import { UNPLACED_SLOT, buildBoard, describeBoardItem, listDestinations, occupiedList, type BoardItem } from "./boardModel";
import { IndexLayoutBoard, type LayoutPanel } from "./IndexLayoutBoard";
import type { BoardActions } from "./IndexLayoutCardMenus";
import { createLayoutDataHelpers } from "./layoutDataUtils";
import { rowId } from "./LayoutDrugRow";
import { LayoutMoveDialog, type LayoutMoveRequest } from "./LayoutMoveDialog";
import {
  DATASET_LABELS,
  DATASET_ORDER,
  DATASET_SHORT_LABELS,
  countNoun,
  describeLayoutChanges,
  isLayoutConflictMessage,
  normalizeManual,
  slotName,
  type LayoutChange,
} from "./layoutModel";
import {
  addCategory,
  addSlug,
  addSection,
  bumpSlug,
  collectPlacedSlugs,
  moveSlug,
  placeSection,
  removeCategory,
  removeSection,
  removeSlug,
  renameSection,
  slotsEqual,
  sortCategory,
  sortSlot,
  updateCategoryIdentity,
  type LayoutSlot,
} from "./layoutOps";
import { LayoutWorkingChanges } from "./LayoutWorkingChanges";
import { UnplacedTray } from "./UnplacedTray";
import { useLayoutConfirms } from "./useLayoutConfirms";
import { useLayoutHistory } from "./useLayoutHistory";
import { type IndexLayoutTabProps, type ManualDatasetKey, type ManualIndexConfig, type SubstanceOption } from "./types";
import { areManualsEqual } from "./utils";

const DATASET_ICONS: Record<ManualDatasetKey, IconName> = {
  psychoactive: "fluent:brain-circuit-28-filled",
  chemical: "solar:benzene-ring-linear",
  mechanism: "fa-solid:cogs",
};

const HISTORY_SHORTCUTS: readonly DevShortcut[] = [
  { keys: "/", label: "Find a substance on the board" },
  { keys: "Cmd+Z or Ctrl+Z", label: "Undo the last layout change" },
  { keys: "Shift+Cmd+Z or Shift+Ctrl+Z", label: "Redo" },
];

const WORKING_CHANGES_ID = "index-layout-working-changes";

type DatasetState = { manual: ManualIndexConfig; original: ManualIndexConfig; dirty: boolean };

function DatasetChoices({
  value,
  onChange,
  dirty,
  counts,
}: {
  value: ManualDatasetKey;
  onChange: (next: ManualDatasetKey) => void;
  dirty: Record<ManualDatasetKey, boolean>;
  counts: Record<ManualDatasetKey, number>;
}) {
  return (
    <div
      role="group"
      aria-label="Index dataset"
      className="grid grid-cols-3 gap-1 rounded-card border border-[color:var(--editor-panel-border)] bg-[var(--editor-panel-bg-subtle)] p-1"
    >
      {DATASET_ORDER.map((key) => {
        const selected = key === value;
        return (
          <Button
            key={key}
            type="button"
            variant="secondary" shape="pill" selected={selected}
            size="pill"
            aria-pressed={selected}
            onClick={() => onChange(key)}
            className={cn("h-auto min-h-11 w-full flex-col gap-0.5 rounded-control px-1.5 py-1.5 leading-tight", TOUCH_HALO_Y)}
          >
            <span className="flex items-center gap-1.5 text-sm font-medium">
              <Icon icon={DATASET_ICONS[key]} size={14} className="hidden shrink-0 sm:inline" />
              <span className="sm:hidden">{DATASET_SHORT_LABELS[key]}</span>
              <span className="hidden sm:inline">{DATASET_LABELS[key]}</span>
            </span>
            <span className={cn("flex items-center gap-1.5 text-xs tabular-nums", selected ? "opacity-80" : "theme-text-faint")}>
              <span className="sr-only">, </span>
              {countNoun(counts[key], "category", "categories")}
              {dirty[key] ? (
                <>
                  <span aria-hidden className="theme-dev-unsaved-dot inline-block size-1.5 shrink-0 rounded-full" />
                  <span className="sr-only">, in draft</span>
                </>
              ) : null}
            </span>
          </Button>
        );
      })}
    </div>
  );
}

function NewCategoryPopover({
  open,
  onOpenChange,
  onAdd,
  existing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (label: string) => void;
  existing: readonly string[];
}) {
  const [label, setLabel] = useState("");
  const taken = existing.some((name) => name.trim().toLowerCase() === label.trim().toLowerCase());

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (next) setLabel("");
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Icon icon="lucide:plus" size={14} />
          New category
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(18rem,calc(100vw-2rem))] p-3">
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!label.trim()) return;
            onAdd(label.trim());
            onOpenChange(false);
          }}
        >
          <EditorField
            label="Category name"
            htmlFor="new-category-label"
            description={taken
              ? "A category with this name exists already. A second one gets its own key."
              : "It lands in the shortest column of the All tab. The icon follows the name; change it from the card's menu."}
          >
            <Input
              id="new-category-label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              inputSize="sm"
              placeholder="Anxiolytic"
              autoComplete="off"
            />
          </EditorField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" size="sm" disabled={!label.trim()}>
              Add category
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}

type FinderHit = { key: string; name: string; where: string; slot: LayoutSlot | null; slug: string };

function BoardFinder({
  hits,
  query,
  onQueryChange,
  onPick,
  inputRef,
}: {
  hits: FinderHit[];
  query: string;
  onQueryChange: (value: string) => void;
  onPick: (hit: FinderHit) => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const shown = hits.slice(0, 8);
  return (
    <div className="w-full max-w-md space-y-2">
      <div className="relative">
        <Icon icon="lucide:search" size={16} className="theme-text-faint pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
        <Input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && query) {
              event.preventDefault();
              onQueryChange("");
            }
          }}
          inputSize="sm"
          className="pl-9 pr-10"
          aria-label="Find a substance on the board"
          aria-keyshortcuts="/"
          placeholder="Find a substance on the board"
          autoComplete="off"
        />
        {query ? null : (
          <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 [@media(pointer:coarse)]:hidden">
            <kbd className="theme-dev-kbd">/</kbd>
          </span>
        )}
      </div>
      {query.trim() ? (
        <div aria-live="polite">
          {shown.length === 0 ? (
            <p className="theme-text-muted px-1 text-sm">{`Nothing on this board or in the tray matches “${query.trim()}”.`}</p>
          ) : (
            <ul aria-label="Matches on the board" className="theme-dev-link-list -mx-2.5">
              {shown.map((hit) => (
                <li key={hit.key}>
                  <button
                    type="button"
                    onClick={() => onPick(hit)}
                    className="theme-dev-link-row flex min-h-11 w-full items-center justify-between gap-3 rounded-control px-2.5 py-1.5 text-left text-sm"
                  >
                    <span className="min-w-0">
                      <span className="theme-text-primary block break-words font-medium">{hit.name}</span>
                      <span className="theme-text-muted block break-words text-xs">
                        <span className="sr-only">, </span>
                        {hit.where}
                      </span>
                    </span>
                    <Icon icon={hit.slot ? "lucide:locate-fixed" : "lucide:corner-down-right"} size={14} className="theme-dev-link-row-chevron shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {hits.length > shown.length ? (
            <p className="theme-text-faint px-1 pt-1 text-xs">{`${hits.length - shown.length} more. Type more of the name.`}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function LayoutChangeList({ groups, compact = false }: { groups: Array<{ key: ManualDatasetKey; changes: LayoutChange[] }>; compact?: boolean }) {
  return (
    <div className={cn("space-y-4", compact && "space-y-3")}>
      {groups.map(({ key, changes }) => (
        <section key={key} aria-label={`${DATASET_LABELS[key]} layout changes`} className="space-y-1.5">
          <h3 className="type-meta-label theme-text-muted">{`${DATASET_LABELS[key]}, ${countNoun(changes.length, "change")}`}</h3>
          {compact ? (
            <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
              {changes.map((change) => (
                <li key={change.key} className="theme-text-primary break-words">{change.text}</li>
              ))}
            </ul>
          ) : (
            <CappedList
              items={changes}
              getKey={(change) => change.key}
              label={`${DATASET_LABELS[key]} layout changes`}
              noun="changes"
              renderItem={(change) => (
                <p className="theme-text-primary min-h-10 break-words px-2.5 py-2 text-sm">{change.text}</p>
              )}
            />
          )}
        </section>
      ))}
    </div>
  );
}

export function IndexLayoutTab({
  commitPanel,
  commit,
  datasetMarkdown = "",
  hasDatasetChanges = false,
  onCopyDatasetMarkdown,
  onDownloadDatasetMarkdown,
}: IndexLayoutTabProps) {
  const devMode = useDevMode();
  const {
    psychoactiveIndexManual,
    chemicalIndexManual,
    mechanismIndexManual,
    replacePsychoactiveIndexManual,
    replaceChemicalIndexManual,
    replaceMechanismIndexManual,
    resetPsychoactiveIndexManual,
    resetChemicalIndexManual,
    resetMechanismIndexManual,
    getOriginalPsychoactiveIndexManual,
    getOriginalChemicalIndexManual,
    getOriginalMechanismIndexManual,
    retryIndexLayouts,
  } = devMode;
  const { allSubstanceRecords, allSubstancesBySlug, getMechanismSummary } = useLibrary();

  const [dataset, setDataset] = useState<ManualDatasetKey>("psychoactive");
  const [view, setView] = useState("all");
  const [newCategoryOpen, setNewCategoryOpen] = useState(false);
  const [moveRequest, setMoveRequest] = useState<LayoutMoveRequest | null>(null);
  const [dropMessage, setDropMessage] = useState<string | null>(null);
  const [lastChange, setLastChange] = useState<string | null>(null);
  const [finderQuery, setFinderQuery] = useState("");
  const finderRef = useRef<HTMLInputElement | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const changesHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);

  const datasets = useMemo<Record<ManualDatasetKey, DatasetState>>(() => {
    const read = (manual: ManualIndexConfig, original: ManualIndexConfig): DatasetState => ({
      manual,
      original,
      dirty: !areManualsEqual(normalizeManual(original), normalizeManual(manual)),
    });
    return {
      psychoactive: read(psychoactiveIndexManual, getOriginalPsychoactiveIndexManual()),
      chemical: read(chemicalIndexManual, getOriginalChemicalIndexManual()),
      mechanism: read(mechanismIndexManual, getOriginalMechanismIndexManual()),
    };
  }, [
    chemicalIndexManual,
    getOriginalChemicalIndexManual,
    getOriginalMechanismIndexManual,
    getOriginalPsychoactiveIndexManual,
    mechanismIndexManual,
    psychoactiveIndexManual,
  ]);

  const rawManual = datasets[dataset].manual;
  useEffect(() => setDropMessage(null), [dataset, rawManual]);
  const manual = useMemo(() => normalizeManual(rawManual), [rawManual]);
  const replace =
    dataset === "psychoactive"
      ? replacePsychoactiveIndexManual
      : dataset === "chemical"
        ? replaceChemicalIndexManual
        : replaceMechanismIndexManual;
  const resets = useMemo<Record<ManualDatasetKey, () => void>>(
    () => ({ psychoactive: resetPsychoactiveIndexManual, chemical: resetChemicalIndexManual, mechanism: resetMechanismIndexManual }),
    [resetChemicalIndexManual, resetMechanismIndexManual, resetPsychoactiveIndexManual],
  );

  const history = useLayoutHistory({ dataset, manual: rawManual, replace });
  const { edit: recordEdit } = history;
  const edit = useCallback(
    (transform: (current: ManualIndexConfig) => ManualIndexConfig, label?: string) => {
      const changed = recordEdit((raw) => {
        const safe = normalizeManual(raw);
        const next = transform(safe);
        return next === safe ? raw : next;
      }, label);
      if (changed && label) setLastChange(`${label}.`);
    },
    [recordEdit],
  );

  const { sortSlugsForDataset } = useMemo(
    () => createLayoutDataHelpers(allSubstanceRecords, allSubstancesBySlug),
    [allSubstanceRecords, allSubstancesBySlug],
  );

  const original = datasets[dataset].original;
  const board = useMemo(
    () => buildBoard(manual, allSubstancesBySlug, { dataset, original, getMechanismSummary }),
    [manual, allSubstancesBySlug, dataset, original, getMechanismSummary],
  );
  const destinations = useMemo(() => listDestinations(board), [board]);
  const allSections = useMemo(() => board.flatMap((category) => category.sections), [board]);
  const isDirty = datasets[dataset].dirty;
  const dirtyDatasets = useMemo<Record<ManualDatasetKey, boolean>>(
    () => ({ psychoactive: datasets.psychoactive.dirty, chemical: datasets.chemical.dirty, mechanism: datasets.mechanism.dirty }),
    [datasets],
  );
  const categoryCounts = useMemo<Record<ManualDatasetKey, number>>(
    () => ({
      psychoactive: normalizeManual(datasets.psychoactive.manual).categories.length,
      chemical: normalizeManual(datasets.chemical.manual).categories.length,
      mechanism: normalizeManual(datasets.mechanism.manual).categories.length,
    }),
    [datasets],
  );

  useEffect(() => {
    if (!pendingFocus) return;
    const frame = requestAnimationFrame(() => {
      const row = document.querySelector(`[data-row="${CSS.escape(pendingFocus)}"]`);
      const collapsed = row?.closest<HTMLElement>("[inert]");
      const target = collapsed
        ? document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(collapsed.id)}"]`)
        : row?.querySelector<HTMLElement>('[data-control="menu"]') ?? row?.querySelector<HTMLElement>("button");
      (target ?? finderRef.current)?.focus();
      setPendingFocus(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingFocus, board]);

  const resolveName = useCallback(
    (slug: string) => allSubstancesBySlug.get(slug)?.name ?? slug,
    [allSubstancesBySlug],
  );
  const listName = useCallback((slot: LayoutSlot) => slotName(board, slot), [board]);

  const superTabs = useMemo(() => {
    if (dataset !== "psychoactive") return [];
    const keys = new Set(board.map((category) => category.key));
    return resolveSubstanceIndexSuperTabs((key) => keys.has(key));
  }, [board, dataset]);

  const substanceOptions = useMemo<SubstanceOption[]>(
    () =>
      allSubstanceRecords
        .map((record) => ({
          slug: record.slug,
          name: record.name,
          alias: record.aliases?.[0],
          isHidden: record.isHidden,
        }))
        .sort((first, second) => first.name.localeCompare(second.name)),
    [allSubstanceRecords],
  );

  const placed = useMemo(() => collectPlacedSlugs(manual), [manual]);
  const unplaced = useMemo(() => {
    const publicGaps: BoardItem[] = [];
    const hidden: BoardItem[] = [];
    for (const [slug, record] of allSubstancesBySlug) {
      if (placed.has(slug)) continue;
      const item = describeBoardItem(slug, record);
      (item.hiddenOnSite ? hidden : publicGaps).push(item);
    }
    publicGaps.sort((first, second) => first.name.localeCompare(second.name));
    hidden.sort((first, second) => first.name.localeCompare(second.name));
    return { publicGaps, hidden };
  }, [allSubstancesBySlug, placed]);

  const addOptions = useMemo(
    () =>
      [...unplaced.publicGaps, ...unplaced.hidden]
        .sort((first, second) => first.name.localeCompare(second.name))
        .map((item) => {
          const alias = allSubstancesBySlug.get(item.slug)?.aliases?.[0];
          const hidden = item.issues.includes("hidden") ? "Hidden on the site" : undefined;
          return {
            value: item.slug,
            label: item.name,
            hint: [hidden, alias].filter(Boolean).join(" · ") || undefined,
          };
        }),
    [allSubstancesBySlug, unplaced],
  );

  const production = commit?.destination === "production";
  const publishingNote = production
    ? "The public index changes when you commit to production."
    : commit?.destination === "proposal"
      ? "Submit your proposal for review. An admin publishes approved changes."
      : "Draft edits leave the public index unchanged.";

  const { confirm, dialog: confirmDialog } = useConfirm();
  const { requestRemoveCategory, requestRemoveSection, requestRevertDataset } = useLayoutConfirms({
    confirm,
    publishingNote,
    datasetLabel: DATASET_LABELS[dataset],
    categories: manual.categories,
    substanceOptions,
    removeCategory: (categoryKey) => {
      const label = manual.categories.find((category) => category.key === categoryKey)?.label ?? categoryKey;
      edit((current) => removeCategory(current, categoryKey), `Removed the ${label} category`);
      if (view === categoryKey) setView("all");
    },
    removeSection: (categoryKey, sectionKey, keepDrugs) => {
      const label = listName({ categoryKey, sectionKey });
      edit((current) => removeSection(current, categoryKey, sectionKey, keepDrugs), `Removed the ${label} section`);
    },
    revertDataset: () => {
      resets[dataset]();
      history.forget();
      setLastChange(`Reverted the ${DATASET_LABELS[dataset]} layout to the live one.`);
    },
  });

  const originalLists = useMemo(() => {
    const lists = new Map<string, string[]>();
    for (const category of normalizeManual(datasets[dataset].original).categories) {
      lists.set(`${category.key}::`, category.drugs);
      for (const section of category.sections) lists.set(`${category.key}::${section.key}`, section.drugs);
    }
    return lists;
  }, [dataset, datasets]);
  const isChanged = useCallback(
    (slot: LayoutSlot, slug: string) => {
      const before = originalLists.get(`${slot.categoryKey}::${slot.sectionKey ?? ""}`);
      if (!before || !before.includes(slug)) return true;
      const now = allSections.find((section) => slotsEqual(section.slot, slot))?.items.map((item) => item.slug) ?? [];
      const shared = now.filter((entry) => before.includes(entry));
      const sharedBefore = before.filter((entry) => shared.includes(entry));
      return shared.indexOf(slug) !== sharedBefore.indexOf(slug);
    },
    [allSections, originalLists],
  );

  const slotHolds = useCallback(
    (slot: LayoutSlot, slug: string) =>
      Boolean(occupiedList(allSections, slot, slug)),
    [allSections],
  );

  const actions = useMemo<BoardActions>(
    () => ({
      destinations,
      addOptions,
      listName,
      onBump: (slot, slug, direction) =>
        edit((current) => bumpSlug(current, slot, slug, direction), `Moved ${resolveName(slug)} ${direction} in ${listName(slot)}`),
      onPlace: (slot, slug, place) =>
        edit(
          (current) => moveSlug(current, slot, slug, slot, place === "top" ? 0 : Number.MAX_SAFE_INTEGER),
          `Moved ${resolveName(slug)} to the ${place === "top" ? "top" : "end"} of ${listName(slot)}`,
        ),
      onRequestMove: setMoveRequest,
      onMove: (from, slug, to) =>
        edit(
          (current) =>
            slotsEqual(from, UNPLACED_SLOT)
              ? addSlug(current, to, slug)
              : slotsEqual(to, UNPLACED_SLOT)
                ? removeSlug(current, from, slug)
                : moveSlug(current, from, slug, to),
          slotsEqual(from, UNPLACED_SLOT)
            ? `Placed ${resolveName(slug)} in ${listName(to)}`
            : slotsEqual(to, UNPLACED_SLOT)
              ? `Took ${resolveName(slug)} out of ${listName(from)}`
              : `Moved ${resolveName(slug)} to ${listName(to)}`,
        ),
      onRemoveSlug: (slot, slug) => {
        const items = allSections.find((section) => slotsEqual(section.slot, slot))?.items ?? [];
        const at = items.findIndex((item) => item.slug === slug);
        const neighbour = items[at + 1] ?? items[at - 1];
        edit((current) => removeSlug(current, slot, slug), `Removed ${resolveName(slug)} from ${listName(slot)}`);
        if (neighbour) setPendingFocus(rowId(slot, neighbour.slug));
      },
      onAddSlug: (slot, slug) =>
        edit((current) => addSlug(current, slot, slug), `Added ${resolveName(slug)} to ${listName(slot)}`),
      onSortSlot: (slot) =>
        edit((current) => sortSlot(current, slot, (slugs) => sortSlugsForDataset(dataset, slugs)), `Sorted ${listName(slot)} A to Z`),
      onSortCategory: (categoryKey) =>
        edit(
          (current) => sortCategory(current, categoryKey, (slugs) => sortSlugsForDataset(dataset, slugs)),
          `Sorted every list in ${listName({ categoryKey, sectionKey: null })} A to Z`,
        ),
      onPlaceSection: (categoryKey, sectionKey, targetSectionKey, placement) =>
        edit(
          (current) => placeSection(current, categoryKey, sectionKey, targetSectionKey, placement),
          `Moved the ${listName({ categoryKey, sectionKey })} section ${placement === "before" ? "up" : "down"}`,
        ),
      onRenameSection: (categoryKey, sectionKey, label) =>
        edit(
          (current) => renameSection(current, categoryKey, sectionKey, label),
          `Renamed ${listName({ categoryKey, sectionKey })} to ${label}`,
        ),
      onAddSection: (categoryKey, label) =>
        edit(
          (current) => addSection(current, categoryKey, label).manual,
          `Added the ${label} section to ${listName({ categoryKey, sectionKey: null })}`,
        ),
      onRemoveSection: requestRemoveSection,
      onUpdateCategory: (categoryKey, patch) =>
        edit(
          (current) => updateCategoryIdentity(current, categoryKey, patch),
          `Changed the name and icon of ${listName({ categoryKey, sectionKey: null })}`,
        ),
      onRemoveCategory: requestRemoveCategory,
      isChanged,
    }),
    [addOptions, allSections, isChanged, dataset, destinations, edit, listName, requestRemoveCategory, requestRemoveSection, resolveName, sortSlugsForDataset],
  );

  const handleDrop = useCallback(
    (from: LayoutSlot, slug: string, to: LayoutSlot, index: number) => {
      const name = resolveName(slug);
      if (slotsEqual(to, UNPLACED_SLOT)) {
        edit((current) => removeSlug(current, from, slug), `Took ${name} out of ${listName(from)}`);
        return;
      }
      if (slotsEqual(from, UNPLACED_SLOT)) {
        edit((current) => addSlug(current, to, slug, index), `Placed ${name} in ${listName(to)}`);
        return;
      }
      const count = allSections.find((section) => slotsEqual(section.slot, to))?.items.length ?? 0;
      edit(
        (current) => moveSlug(current, from, slug, to, index),
        slotsEqual(from, to) ? `Moved ${name} to position ${Math.min(index + 1, count)} in ${listName(to)}` : `Moved ${name} to ${listName(to)}`,
      );
    },
    [allSections, edit, listName, resolveName],
  );

  const tabItems = useMemo<PublicSegmentedTabItem[]>(() => {
    if (dataset === "psychoactive") {
      return buildSubstanceIndexTabItems(board.map((category) => ({ ...category, name: category.label })));
    }
    return [
      { id: "all", label: "All", icon: SUBSTANCE_INDEX_ICON, prominence: "major" },
      ...board.map((category) => ({ id: category.key, label: category.label, icon: category.icon })),
    ];
  }, [board, dataset]);

  const panels = useMemo<LayoutPanel[]>(() => {
    if (view === "all") {
      return orderCategoriesForAllTab(board).map((category) => ({
        key: category.key,
        category,
        sections: category.sections,
        title: category.label,
        hideIcon: false,
        chrome: "category" as const,
      }));
    }

    const superTab = superTabs.find((tab) => tab.id === view);
    if (superTab) {
      return superTab.memberKeys
        .map((key) => board.find((category) => category.key === key))
        .filter((category): category is (typeof board)[number] => category !== undefined)
        .map((category) => ({
          key: category.key,
          category,
          sections: category.sections,
          title: category.label,
          hideIcon: false,
          chrome: "category" as const,
        }));
    }

    const category = board.find((entry) => entry.key === view);
    if (!category) return [];
    return category.sections.map((section) => ({
      key: section.id,
      category,
      sections: [section],
      title: section.label ?? category.label,
      hideIcon: true,
      chrome: "section" as const,
      siblings: category.sections,
    }));
  }, [board, superTabs, view]);

  const finderHits = useMemo<FinderHit[]>(() => {
    const needle = finderQuery.trim().toLowerCase();
    if (!needle) return [];
    const hits: FinderHit[] = [];
    for (const section of allSections) {
      for (const item of section.items) {
        if (!item.name.toLowerCase().includes(needle) && !item.slug.includes(needle)) continue;
        hits.push({ key: rowId(section.slot, item.slug), name: item.name, where: listName(section.slot), slot: section.slot, slug: item.slug });
      }
    }
    for (const item of [...unplaced.publicGaps, ...unplaced.hidden]) {
      if (!item.name.toLowerCase().includes(needle) && !item.slug.includes(needle)) continue;
      hits.push({ key: `tray:${item.slug}`, name: item.name, where: "Not in this index. Pick a list for it.", slot: null, slug: item.slug });
    }
    return hits;
  }, [allSections, finderQuery, listName, unplaced]);

  const revealRow = (slot: LayoutSlot, slug: string) => {
    // A category's General list mounts with its first placement.
    if (!panels.some((panel) => panel.category.key === slot.categoryKey)) setView("all");
    setPendingFocus(rowId(slot, slug));
  };

  const pickHit = (hit: FinderHit) => {
    setFinderQuery("");
    if (!hit.slot) {
      setMoveRequest({ from: UNPLACED_SLOT, slug: hit.slug, name: hit.name, fromLabel: null });
      return;
    }
    revealRow(hit.slot, hit.slug);
  };

  const undo = useCallback(() => {
    const label = history.undo();
    if (history.canUndo) setLastChange(label ? `Undid: ${label.charAt(0).toLowerCase()}${label.slice(1)}.` : "Undid the last change.");
  }, [history]);
  const redo = useCallback(() => {
    const label = history.redo();
    if (history.canRedo) setLastChange(label ? `Redid: ${label.charAt(0).toLowerCase()}${label.slice(1)}.` : "Redid the change.");
  }, [history]);

  const changeGroups = useMemo(
    () =>
      DATASET_ORDER.filter((key) => datasets[key].dirty)
        .map((key) => ({ key, changes: describeLayoutChanges(datasets[key].original, datasets[key].manual, resolveName) }))
        .filter((group) => group.changes.length > 0),
    [datasets, resolveName],
  );
  const changedDatasets = DATASET_ORDER.filter((key) => datasets[key].dirty);

  const requestCommit = useCallback(() => {
    commit?.requestCommit(changeGroups.length > 0 ? <LayoutChangeList groups={changeGroups} compact /> : undefined);
  }, [changeGroups, commit]);

  useDevShortcuts(useMemo<DevShortcut[]>(
    () => [
      ...HISTORY_SHORTCUTS,
      ...(commit ? [{ keys: "Cmd+S", label: production ? "Commit your working changes (asks first)" : "Submit your working changes for review" }] : []),
    ],
    [commit, production],
  ));

  const keyRef = useRef({ undo, redo, commit, requestCommit });
  keyRef.current = { undo, redo, commit, requestCommit };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey && !event.defaultPrevented) {
        const target = event.target as HTMLElement | null;
        if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
        if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
        event.preventDefault();
        finderRef.current?.focus();
        return;
      }
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      const dialogOpen = Boolean(document.querySelector('[role="dialog"], [role="alertdialog"]'));
      if (key === "s") {
        const current = keyRef.current;
        if (!current.commit) return;
        event.preventDefault();
        if (!dialogOpen && current.commit.canCommit) current.requestCommit();
        return;
      }
      if (key !== "z") return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || /^(input|textarea|select)$/i.test(target?.tagName ?? "")) return;
      if (dialogOpen) return;
      event.preventDefault();
      if (event.shiftKey) keyRef.current.redo();
      else keyRef.current.undo();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const conflictNotice = commit?.notice?.type === "error" && isLayoutConflictMessage(commit.notice.message);
  useEffect(() => {
    if (conflictNotice) retryIndexLayouts?.();
  }, [conflictNotice, retryIndexLayouts]);

  const [submittedDatasets, setSubmittedDatasets] = useState<ManualDatasetKey[]>([]);
  const dirtyBeforeCommit = useRef<ManualDatasetKey[]>([]);
  if (changedDatasets.length > 0) dirtyBeforeCommit.current = changedDatasets;
  const commitNotice = commit?.notice ?? null;
  const { forgetAll } = history;
  useEffect(() => {
    if (commitNotice?.type !== "success") return;
    forgetAll();
    setLastChange(null);
    if (commit?.destination === "proposal") setSubmittedDatasets(dirtyBeforeCommit.current);
    else setSubmittedDatasets([]);
  }, [commit?.destination, commitNotice, forgetAll]);

  const loadLatest = useCallback(() => {
    const names = changedDatasets.map((key) => DATASET_LABELS[key]);
    confirm({
      title: "Load the latest layouts?",
      description: `Your changes to the ${names.join(" and ")} ${names.length === 1 ? "layout are" : "layouts are"} dropped and the layouts load as they are live now. Changes from other tools stay.`,
      confirmLabel: "Drop my changes and load",
      destructive: true,
      onConfirm: () => {
        retryIndexLayouts?.();
        for (const key of changedDatasets) resets[key]();
        history.forget();
        commit?.dismissNotice();
        setLastChange("Loaded the latest layouts.");
      },
    });
  }, [changedDatasets, commit, confirm, history, resets, retryIndexLayouts]);

  const undoKey = useModifierKeyLabel("Z");
  const redoKey = undoKey.startsWith("⌘") ? "⇧⌘Z" : "Ctrl Shift Z";
  const saveKeyLabel = useModifierKeyLabel("S");
  const placedCount = placed.size;
  const pendingCount = changeGroups.reduce((sum, group) => sum + group.changes.length, 0)
    + (commit?.scope.find((entry) => entry.id === "articles")?.count ?? 0);
  const reviewing = reviewOpen && Boolean(commit?.hasPendingChanges);
  useEffect(() => {
    if (!commit?.hasPendingChanges) setReviewOpen(false);
  }, [commit?.hasPendingChanges]);

  const focusReview = useCallback(() => {
    document.getElementById(WORKING_CHANGES_ID)?.scrollIntoView({ block: "start" });
    changesHeadingRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (reviewing) focusReview();
  }, [focusReview, reviewing]);

  const workingChanges = commit ? (
    <LayoutWorkingChanges
      commit={commit}
      id={WORKING_CHANGES_ID}
      headingRef={changesHeadingRef}
      expanded={reviewing}
      onCollapse={() => setReviewOpen(false)}
      pendingSummary={pendingCount ? countNoun(pendingCount, "pending change") : "Pending changes"}
      publishingNote={publishingNote}
      conflict={conflictNotice}
      onLoadLatest={changedDatasets.length > 0 ? loadLatest : undefined}
      saveKeyLabel={saveKeyLabel}
      onCommit={requestCommit}
      datasetMarkdown={datasetMarkdown}
      hasDatasetChanges={hasDatasetChanges}
      onCopyDatasetMarkdown={onCopyDatasetMarkdown}
      onDownloadDatasetMarkdown={onDownloadDatasetMarkdown}
    >
      {changeGroups.length > 0 ? <LayoutChangeList groups={changeGroups} /> : null}
    </LayoutWorkingChanges>
  ) : commitPanel ? <div>{commitPanel}</div> : null;

  const emptyView = view === "all" ? (
    <div className="mx-auto max-w-md space-y-3 text-center">
      <p className="theme-text-primary text-base font-semibold">{`No categories in the ${DATASET_LABELS[dataset]} layout yet`}</p>
      <p className="theme-text-muted text-sm">Readers see an empty index until one exists. Start with a category, then add its substances.</p>
      <Button type="button" variant="accent" size="sm" onClick={() => setNewCategoryOpen(true)}>
        <Icon icon="lucide:plus" size={14} />
        Add a category
      </Button>
    </div>
  ) : (
    <div className="mx-auto max-w-md space-y-3 text-center">
      <p className="theme-text-muted text-sm">This category no longer exists in the draft.</p>
      <Button type="button" variant="outline" size="sm" onClick={() => setView("all")}>
        Show all categories
      </Button>
    </div>
  );

  return (
    <div className="space-y-4 sm:space-y-6">
      {workingChanges}
      {confirmDialog}

      <DevToolSection
        tool="index-layout"
        description="Drag a grip or use the row menu."
      >
        <div className="space-y-2 sm:space-y-4">
          <div className="flex flex-col gap-2 sm:gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="w-full lg:max-w-2xl">
              <DatasetChoices
                value={dataset}
                onChange={(next) => {
                  setDataset(next);
                  setView("all");
                  setLastChange(null);
                }}
                dirty={dirtyDatasets}
                counts={categoryCounts}
              />
            </div>
            <div role="group" aria-label="Layout actions" className="flex flex-wrap items-center gap-2">
              <NewCategoryPopover
                open={newCategoryOpen}
                onOpenChange={setNewCategoryOpen}
                existing={manual.categories.map((category) => category.label)}
                onAdd={(label) => edit((current) => addCategory(current, label, "").manual, `Added the ${label} category`)}
              />
              <Button type="button" variant="ghostDestructive" size="sm" disabled={!isDirty} onClick={requestRevertDataset}>
                <Icon icon="lucide:rotate-ccw" size={14} />
                Revert layout
              </Button>
            </div>
          </div>
          <p className="theme-text-muted flex flex-wrap items-center gap-x-2 text-sm tabular-nums" aria-live="polite">
            <span className="theme-text-primary hidden font-medium sm:inline">{DATASET_LABELS[dataset]} ·</span>
            <span>{`${countNoun(placedCount, "substance")} placed`}</span>
            <span className="hidden sm:inline">
              · {unplaced.publicGaps.length === 0
                ? "All public substances placed"
                : `${countNoun(unplaced.publicGaps.length, "public substance")} left out`}
            </span>
            {isDirty ? (
              <span className="theme-text-primary inline-flex items-center gap-1.5">
                <span aria-hidden className="theme-dev-unsaved-dot inline-block size-1.5 rounded-full" />
                In draft
              </span>
            ) : submittedDatasets.includes(dataset) ? (
              <span>Submitted for review. An admin publishes approved changes.</span>
            ) : (
              <span>· Live layout</span>
            )}
          </p>
          <BoardFinder hits={finderHits} query={finderQuery} onQueryChange={setFinderQuery} onPick={pickHit} inputRef={finderRef} />
        </div>
      </DevToolSection>

      <div className="space-y-3 sm:space-y-5">
        <div data-nosnippet className="hidden md:block">
          <PublicSegmentedTabs
            ariaLabel="Edit a tab of the public index"
            value={view}
            onValueChange={setView}
            items={tabItems}
            listClassName="justify-center"
          />
        </div>
        <div className="flex items-center gap-3 md:hidden">
          <label className="theme-text-muted shrink-0 text-sm" htmlFor="index-layout-view">Index tab</label>
          <EditorSelect
            id="index-layout-view"
            selectSize="sm"
            value={view}
            onChange={(event) => setView(event.target.value)}
            options={tabItems.map((item) => ({ value: item.id, label: item.label }))}
          />
        </div>

        <IndexLayoutBoard
          panels={panels}
          columnLayout={dataset === "psychoactive" && view === "all" ? SUBSTANCE_INDEX_ALL_COLUMN_LAYOUT : undefined}
          actions={actions}
          sections={allSections}
          onDrop={handleDrop}
          onRejectedDrop={setDropMessage}
          resolveName={resolveName}
          emptyMessage={emptyView}
          tray={
            <UnplacedTray
              items={unplaced.publicGaps}
              hiddenItems={unplaced.hidden}
              onRequestMove={setMoveRequest}
              datasetLabel={DATASET_LABELS[dataset]}
            />
          }
        />

        <div
          role="region"
          aria-label="History"
          className="theme-portal-rule sticky bottom-0 z-20 -mx-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t bg-[var(--editor-panel-bg)]/95 px-3 py-2.5 backdrop-blur sm:-mx-4 sm:px-4"
        >
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!history.canUndo}
              onClick={undo}
              aria-keyshortcuts="Meta+Z Control+Z"
              title={history.undoLabel ? `Undo: ${history.undoLabel}` : undefined}
            >
              <Icon icon="lucide:undo-2" size={14} />
              Undo
              <span aria-hidden className="[@media(pointer:coarse)]:hidden">
                <kbd className="theme-dev-kbd opacity-70">{undoKey}</kbd>
              </span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!history.canRedo}
              onClick={redo}
              aria-keyshortcuts="Shift+Meta+Z Shift+Control+Z"
              title={history.redoLabel ? `Redo: ${history.redoLabel}` : undefined}
            >
              <Icon icon="lucide:redo-2" size={14} />
              Redo
              <span aria-hidden className="hidden [@media(pointer:fine)]:lg:inline">
                <kbd className="theme-dev-kbd opacity-70">{redoKey}</kbd>
              </span>
            </Button>
          </div>
          <div className="theme-text-muted order-last w-full min-w-0 text-sm sm:order-none sm:w-auto sm:flex-1">
            {dropMessage ? (
              <div className="theme-warning-text flex items-center gap-2">
                {/* The drag sensor announces the rejection. Leave the last edit in its own live region. */}
                <span>{dropMessage}</span>
                <Button type="button" size="xs" variant="ghost" onClick={() => setDropMessage(null)}>Dismiss</Button>
              </div>
            ) : null}
            <p aria-live="polite">
              {lastChange ?? (history.undoLabel ? `Last change: ${history.undoLabel}.` : "No changes yet in this session.")}
            </p>
          </div>
          {commit && commit.hasPendingChanges ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ml-auto"
              aria-expanded={reviewing}
              aria-controls={WORKING_CHANGES_ID}
              onClick={() => reviewing ? focusReview() : setReviewOpen(true)}
            >
              <span aria-hidden className="theme-dev-unsaved-dot inline-block size-1.5 rounded-full" />
              Review changes
            </Button>
          ) : null}
        </div>
      </div>

      <LayoutMoveDialog
        request={moveRequest}
        destinations={destinations}
        holds={slotHolds}
        publishingNote={publishingNote}
        onClose={() => setMoveRequest(null)}
        onMove={(request, to) => {
          setMoveRequest(null);
          actions.onMove(request.from, request.slug, to);
          revealRow(to, slotsEqual(request.from, UNPLACED_SLOT) ? slugify(request.slug) : request.slug);
        }}
        onCloseAutoFocus={(event) => {
          if (pendingFocus) event.preventDefault();
        }}
      />
    </div>
  );
}

