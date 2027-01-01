import { useEditSlots } from "../../EditSlots";
import { ArticleDetailChip } from "./ArticleDetailChip";
import { EffectNoteClamp } from "./EffectNoteClamp.client";
import { useId, type ReactNode } from "react";
import { ExpandIndicator } from "@/components/common/ExpandButton";
import { Icon } from "@/components/common/Icon";
import { cn } from "@/lib/utils";
import {
  SENSORY_CATEGORIES,
  isFlatSubcategoryKey,
  resolveSubcategory,
} from "@/data/subjectiveEffectSubcategories";
import {
  resolveEffectNameAlias,
  type EffectLocation,
} from "@/data/effectNameAliases";
import type { EffectCategory, EffectEntry } from "@/schema";
import { getSubcategories, getSubcategoryData } from "./subjectiveEffectsModel";
import { effectIconName } from "@/utils/josieIcons";
import { publicHref } from "@/utils/publicHref";
import { slugify } from "@/utils/slug";
import { EditableSlot, EditableValue, buildFieldPath } from "../../editing";
import { useT, type MessageValues } from "@/i18n/client";

export { SENSORY_CATEGORIES };

export type EffectNotePathBase = readonly string[];

function getEffectHref(name: string, location?: EffectLocation): string | null {
  const alias = resolveEffectNameAlias(slugify(name), location);

  return alias === undefined ? publicHref.effectFromName(name) : alias;
}

function EffectBadge({
  effect,
  path,
  isExpanded,
  onToggle,
  onSelectEffect,
  location,
}: {
  effect: EffectEntry;
  path?: string;
  isExpanded: boolean;
  onToggle: () => void;
  onSelectEffect?: (name: string) => void;
  location?: EffectLocation;
}) {
  const t = useT();
  const field = useEditSlots()?.field;
  const hasDescription = effect.description?.trim().length > 0;
  const href = getEffectHref(effect.name, location);
  const name = t(effect.name);
  const icon = isExpanded ? effectIconName(href ?? effect.name) : undefined;
  const subtitle = isExpanded
    ? effect.description?.match(/^\(([^)]+)\)\s*[-–\u2014]\s*/)
    : null;

  return (
    <ArticleDetailChip
      name={name}
      href={href}
      onNavigate={
        onSelectEffect ? () => onSelectEffect(slugify(effect.name)) : undefined
      }
      expanded={isExpanded}
      expandedIcon={icon}
      onToggle={onToggle}
      toggleLabel={
        isExpanded
          ? t("Collapse {{effect}} effect description", { effect: name })
          : t("Expand {{effect}} effect description", { effect: name })
      }
    >
      {hasDescription && field && path ? field(path, effect.description, "div") : hasDescription && (
        <>
          {subtitle && (
            <div className="theme-text-muted mb-1 text-xs">{subtitle[1]}</div>
          )}
          <p className="theme-text-secondary text-sm leading-relaxed">
            {subtitle
              ? effect.description.slice(subtitle[0].length)
              : effect.description}
          </p>
        </>
      )}
    </ArticleDetailChip>
  );
}

function EffectsGroup({
  effects,
  paths,
  expandedEffect,
  onToggleEffect,
  onSelectEffect,
  location,
}: {
  effects: EffectEntry[];
  paths?: Map<EffectEntry, string>;
  expandedEffect: string | null;
  onToggleEffect: (name: string) => void;
  onSelectEffect?: (name: string) => void;
  location?: EffectLocation;
}) {
  const groupId = useId();
  return (
    <div className="flex flex-wrap gap-2">
      {effects.map((effect) => {
        const key = `${groupId}-${effect.name}`;
        return (
          <EffectBadge
            key={key}
            effect={effect}
            path={paths?.get(effect)}
            isExpanded={expandedEffect === key}
            onToggle={() => onToggleEffect(key)}
            onSelectEffect={onSelectEffect}
            location={location}
          />
        );
      })}
    </div>
  );
}

function MaybeEditable({
  children,
  label,
  labelValues,
  path,
  value,
}: {
  children: ReactNode;
  label: string;
  labelValues?: MessageValues;
  path?: string;
  value: string;
}) {
  if (!path) return <>{children}</>;

  return (
    <EditableValue
      as="div"
      label={label}
      labelValues={labelValues}
      path={path}
      value={value ?? ""}
    >
      {children}
    </EditableValue>
  );
}

export function CollapsibleStage({
  name,
  note,
  isExpanded,
  onToggle,
  notePath,
}: {
  name: string;
  note: string;
  isExpanded: boolean;
  onToggle: () => void;
  notePath?: string;
}) {
  const t = useT();
  const { label: rawStageLabel, icon: stageIcon } = resolveSubcategory(name);
  const stageLabel = t(rawStageLabel);
  const hasNote = note?.trim().length > 0;
  const panelId = `subjective-stage-${slugify(name)}-note`;

  const rowContent = (
    <>
      {stageIcon && (
        <Icon
          icon={stageIcon}
          size={20}
          className="theme-icon-accent shrink-0"
        />
      )}
      <span className="theme-text-primary min-w-0 flex-1 text-sm font-semibold">
        {stageLabel}
      </span>
    </>
  );

  return (
    <div
      className="theme-progressive-stage rounded-card"
      data-expanded={isExpanded || undefined}
    >
      {hasNote ? (
        <button
          type="button"
          onClick={(event) => {
            // Safari does not focus a clicked button. Keep the toggle as the
            // reading position while the note opens or closes below it.
            event.currentTarget.focus({ preventScroll: true });
            onToggle();
          }}
          aria-expanded={isExpanded}
          aria-controls={panelId}
          className={cn(
            "theme-progressive-stage-trigger flex w-full items-center gap-3 rounded-card px-3 py-3 text-start",
            "theme-focus-ring",
          )}
        >
          {rowContent}
          <ExpandIndicator
            isExpanded={isExpanded}
            className="theme-text-muted shrink-0"
          />
        </button>
      ) : (
        <div className="flex w-full items-center gap-3 px-3 py-3">
          {rowContent}
        </div>
      )}
      {hasNote && (
        <div
          id={panelId}
          inert={!isExpanded || undefined}
          aria-hidden={!isExpanded || undefined}
          className={cn(
            "grid motion-safe:transition-[grid-template-rows] motion-safe:duration-base motion-safe:ease-out",
            isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          )}
        >
          <div className="overflow-hidden">
            <MaybeEditable
              label="{{label}} note"
              labelValues={{ label: stageLabel }}
              path={notePath}
              value={note}
            >
              <p className="theme-text-secondary pb-3 pe-3 ps-[2.625rem] text-sm leading-relaxed">
                {note}
              </p>
            </MaybeEditable>
          </div>
        </div>
      )}
      {!hasNote && notePath ? (
        <EditableSlot
          className="pb-3 pe-3 ps-[2.625rem]"
          emptyLabel="Add a {{label}} note"
          label="{{label}} note"
          labelValues={{ label: stageLabel }}
          path={notePath}
          value={note ?? ""}
        />
      ) : null}
    </div>
  );
}

function SubcategorySection({
  subcategory,
  subcategoryData,
  paths,
  expandedEffect,
  onToggleEffect,
  onSelectEffect,
  isGeneral,
  location,
  notePathBase,
}: {
  subcategory: string;
  subcategoryData: { note: string; effects: EffectEntry[] };
  paths?: Map<EffectEntry, string>;
  expandedEffect: string | null;
  onToggleEffect: (name: string) => void;
  onSelectEffect?: (name: string) => void;
  isGeneral: boolean;
  location?: EffectLocation;
  notePathBase?: EffectNotePathBase;
}) {
  const t = useT();
  const hasSubcategoryNote = subcategoryData.note?.trim().length > 0;
  const { label: rawSubcategoryLabel, icon: subcategoryIcon } =
    resolveSubcategory(subcategory);
  const subcategoryLabel = t(rawSubcategoryLabel);
  const notePath = notePathBase
    ? buildFieldPath(...notePathBase, subcategory, "note")
    : undefined;

  return (
    <div
      className={cn(
        !isGeneral && "theme-effect-subcategory ps-5 pt-5 first:pt-0 sm:ps-6",
      )}
    >
      {!isGeneral && (
        <h4 className="theme-text-secondary mb-2.5 flex items-center gap-1.5 text-sm font-semibold leading-snug">
          {subcategoryIcon ? (
            <Icon
              icon={subcategoryIcon}
              size={16}
              className="theme-icon-accent"
            />
          ) : (
            <span className="h-1.5 w-1.5 rounded-full bg-dose-accent-muted" />
          )}
          {subcategoryLabel}
        </h4>
      )}
      {hasSubcategoryNote && (
        <MaybeEditable
          label="{{label}} note"
          labelValues={{ label: subcategoryLabel }}
          path={notePath}
          value={subcategoryData.note}
        >
          <EffectNoteClamp subject={rawSubcategoryLabel}>
            {subcategoryData.note}
          </EffectNoteClamp>
        </MaybeEditable>
      )}
      {!hasSubcategoryNote && notePath ? (
        <EditableSlot
          className="mb-3"
          emptyLabel="Add a {{label}} note"
          label="{{label}} note"
          labelValues={{ label: subcategoryLabel }}
          path={notePath}
          value={subcategoryData.note ?? ""}
        />
      ) : null}
      {subcategoryData.effects.length > 0 && (
        <div className={hasSubcategoryNote ? "mt-3" : undefined}>
          <EffectsGroup
            effects={subcategoryData.effects}
            paths={paths}
            expandedEffect={expandedEffect}
            onToggleEffect={onToggleEffect}
            onSelectEffect={onSelectEffect}
            location={location}
          />
        </div>
      )}
    </div>
  );
}

export function CategoryEffects({
  category,
  expandedEffect,
  onToggleEffect,
  onSelectEffect,
  location,
  notePathBase,
}: {
  category: EffectCategory | undefined;
  expandedEffect: string | null;
  onToggleEffect: (name: string) => void;
  onSelectEffect?: (name: string) => void;
  location?: EffectLocation;
  notePathBase?: EffectNotePathBase;
}) {
  const t = useT();
  const editing = useEditSlots()?.field;
  const paths = editing && notePathBase ? new Map<EffectEntry, string>() : undefined;
  const subcategories = getSubcategories(category);
  if (subcategories.length === 0) return null;

  const flatEffects: EffectEntry[] = [];
  const flatNotes: { subcategory: string; note: string }[] = [];
  const grouped: string[] = [];
  for (const subcategory of subcategories) {
    const data = getSubcategoryData(category, subcategory);
    if (paths && notePathBase) data.effects.forEach((effect, index) => {
      paths.set(effect, buildFieldPath(...notePathBase, subcategory, "effects", index, "description"));
    });
    const hasNote = data.note?.trim().length > 0;
    if (
      isFlatSubcategoryKey(subcategory) ||
      (data.effects.length < 2 && !hasNote)
    ) {
      flatEffects.push(...data.effects);
      if (hasNote) flatNotes.push({ subcategory, note: data.note });
    } else {
      grouped.push(subcategory);
    }
  }

  const seen = new Set<string>();
  const dedupedFlat = flatEffects.filter((effect) => {
    if (seen.has(effect.name)) return false;
    seen.add(effect.name);
    return true;
  });

  return (
    <div className="space-y-4">
      {flatNotes.map(({ subcategory, note }) => (
        <MaybeEditable
          key={subcategory}
          label="{{label}} note"
          labelValues={{ label: t(resolveSubcategory(subcategory).label) }}
          path={
            notePathBase
              ? buildFieldPath(...notePathBase, subcategory, "note")
              : undefined
          }
          value={note}
        >
          <EffectNoteClamp subject={resolveSubcategory(subcategory).label}>
            {note}
          </EffectNoteClamp>
        </MaybeEditable>
      ))}
      {dedupedFlat.length > 0 && (
        <EffectsGroup
          effects={dedupedFlat}
          paths={paths}
          expandedEffect={expandedEffect}
          onToggleEffect={onToggleEffect}
          onSelectEffect={onSelectEffect}
          location={location}
        />
      )}
      {grouped.map((subcategory) => (
        <SubcategorySection
          key={subcategory}
          subcategory={subcategory}
          subcategoryData={getSubcategoryData(category, subcategory)}
          paths={paths}
          expandedEffect={expandedEffect}
          onToggleEffect={onToggleEffect}
          onSelectEffect={onSelectEffect}
          isGeneral={false}
          location={location}
          notePathBase={notePathBase}
        />
      ))}
    </div>
  );
}
