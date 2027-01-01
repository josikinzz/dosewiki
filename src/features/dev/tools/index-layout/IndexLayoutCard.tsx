"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { IndexCard, IndexCardSection } from "@/components/common/IndexCard";
import { SearchablePicker } from "@/features/dev/components/SearchablePicker";
import { cn } from "@/lib/utils";
import {
  CategoryMenu,
  SectionMenu,
  type BoardActions,
} from "./IndexLayoutCardMenus";
import type { BoardCategory, BoardSection } from "./boardModel";
import { countNoun } from "./layoutModel";
import { LayoutDrugRow, rowId } from "./LayoutDrugRow";

function entrySummary(entries: number, visible: number) {
  return entries === visible ? null : `${countNoun(entries, "entry", "entries")}, ${visible} visible`;
}

function SlotList({
  category,
  section,
  actions,
}: {
  category: BoardCategory;
  section: BoardSection;
  actions: BoardActions;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: section.id });
  const listLabel = actions.listName(section.slot);

  return (
    <>
      <SortableContext
        id={section.id}
        items={section.items.map((item) => rowId(section.slot, item.slug))}
        strategy={verticalListSortingStrategy}
      >
        <ul
          ref={setNodeRef}
          className={cn(
            "-mb-1 min-h-[2.25rem] space-y-0.5 rounded-card pb-1 transition-colors",
            isOver && "bg-dose-surface-muted ring-1 ring-dose-accent-strong",
          )}
          aria-label={`${listLabel}, ${section.items.length} ${section.items.length === 1 ? "substance" : "substances"}`}
        >
          {section.items.length === 0 ? (
            <li className="theme-text-faint px-3 py-2 text-sm">
              Empty. Drop a substance here or add one below.
            </li>
          ) : null}
          {section.items.map((item, index) => (
            <LayoutDrugRow
              key={rowId(section.slot, item.slug)}
              slot={section.slot}
              item={item}
              index={index}
              count={section.items.length}
              listLabel={listLabel}
              onBump={actions.onBump}
              onPlace={actions.onPlace}
              onRequestMove={actions.onRequestMove}
              onRemove={actions.onRemoveSlug}
              changed={actions.isChanged?.(section.slot, item.slug) ?? false}
            />
          ))}
        </ul>
      </SortableContext>
      <div className="mt-0.5">
        <SearchablePicker
          options={actions.addOptions}
          value={null}
          onChange={(slug) => {
            if (slug) actions.onAddSlug(section.slot, slug);
          }}
          placeholder="Add substance"
          triggerVariant="quiet"
          emptyText="Every substance is already placed in this index."
          ariaLabel={`Add a substance to ${section.label ?? category.label}`}
        />
      </div>
    </>
  );
}

export interface IndexLayoutCardProps {
  category: BoardCategory;
  sections: readonly BoardSection[];
  title: string;
  hideIcon?: boolean;
  chrome: "category" | "section";
  siblings?: readonly BoardSection[];
  actions: BoardActions;
}

export function IndexLayoutCard({
  category,
  sections,
  title,
  hideIcon = false,
  chrome,
  siblings = sections,
  actions,
}: IndexLayoutCardProps) {
  const single = chrome === "section" ? sections[0] : undefined;
  const entries = sections.reduce((total, section) => total + section.items.length, 0);
  const visible = single ? single.items.filter((item) => !item.hiddenOnSite).length : category.total;
  const summary = entrySummary(entries, visible);
  const singleIndex = single ? siblings.indexOf(single) : -1;

  return (
    <IndexCard
      title={title}
      titleHref={single?.label ? single.href : category.href}
      openTitleInNewTab
      icon={category.icon}
      count={visible}
      countLabel={countNoun(visible, "visible substance")}
      hideIcon={hideIcon}
      tone={category.hiddenOnSite ? "dim" : "default"}
      contentId={`layout-card-${single ? single.id : category.key}`}
      description={
        category.hiddenOnSite && chrome === "category"
          ? `${summary ? `${summary}. ` : ""}Nothing visible here, so the site drops this panel.`
          : summary
      }
      actions={
        single ? (
          <SectionMenu
            categoryKey={category.key}
            categoryLabel={category.label}
            section={single}
            previous={singleIndex > 0 ? siblings[singleIndex - 1] : null}
            next={singleIndex >= 0 && singleIndex < siblings.length - 1 ? siblings[singleIndex + 1] : null}
            actions={actions}
          />
        ) : (
          <CategoryMenu category={category} actions={actions} />
        )
      }
    >
      {sections.map((section, index) => {
        const list = <SlotList category={category} section={section} actions={actions} />;
        if (chrome === "section" || section.label === undefined) {
          return <IndexCardSection key={section.id}>{list}</IndexCardSection>;
        }
        const total = section.items.length;
        const detail = entrySummary(total, section.items.filter((item) => !item.hiddenOnSite).length);
        return (
          <IndexCardSection
            key={section.id}
            title={section.label}
            titleHref={section.href}
            openTitleInNewTab
            parentTitle={category.label}
            count={detail ? undefined : total}
            sectionMeta={
              detail || section.hiddenOnSite ? (
                <span className="theme-text-muted min-w-0 text-xs font-normal">
                  {detail}
                  {section.hiddenOnSite && <span className="theme-text-faint">{detail && " · "}Nothing visible on the site</span>}
                </span>
              ) : undefined
            }
            actions={
              <span className="ms-auto flex shrink-0">
                <SectionMenu
                  categoryKey={category.key}
                  categoryLabel={category.label}
                  section={section}
                  previous={index > 0 ? sections[index - 1] : null}
                  next={index < sections.length - 1 ? sections[index + 1] : null}
                  actions={actions}
                />
              </span>
            }
          >
            {list}
          </IndexCardSection>
        );
      })}
    </IndexCard>
  );
}
