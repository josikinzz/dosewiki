"use client";

import { useState, type ReactNode } from "react";
import { ExpandButton } from "@/components/common/ExpandButton";
import { Icon } from "@/components/common/Icon";
import EditableRange from "../../editing/EditableRange.editor";
import { cn } from "@/lib/utils";
import type {
  DosageRoute,
  DurationRoute,
  DurationStage,
} from "@/schema";
import {
  routeHasBioavailability,
  routeHasHalfLife,
} from "@/schema/substance/dosageDurationPresence";
import { useT, useUiLocale } from "@/i18n/client";
import { formatMeasurementQuantity } from "@/i18n/measurementUnits";
import type { Translate } from "@/i18n/messages";
import { useEditSlots } from "../../EditSlots";
import { EditableValue, useArticleEdit } from "../../editing";
import { DOSE_TIERS, DURATION_STAGES } from "./dosageDurationLabels";
import { normalizeDurationStageForDisplay } from "./durationUnits";
import { formatDose, formatRouteLabel } from "./dosageDurationModel";

export { formatDose };

export function formatDuration(
  t: Translate,
  stage: DurationStage | null,
  locale?: string,
): string {
  if (!stage || (stage.min === null && stage.max === null)) return "N/A";
  const { min, max, unit } = normalizeDurationStageForDisplay(t, stage);
  if (min !== null && max !== null) {
    const qty = min === max ? `${min}` : `${min}–${max}`;
    return formatMeasurementQuantity(locale, qty, unit);
  }
  if (min !== null) {
    return formatMeasurementQuantity(locale, `${min}+`, unit);
  }
  return formatMeasurementQuantity(locale, `${max}`, unit);
}

function ExpandableNoteRow({
  ariaLabelBase,
  label,
  panelId,
  value,
  valueContent,
  valuePath,
  valueEmptyLabel,
  notes,
  notesContent,
  notesPath,
  notesEmptyLabel,
}: {
  ariaLabelBase: string;
  label: string;
  panelId: string;
  value: string;
  valueContent: ReactNode;
  valuePath?: string;
  valueEmptyLabel?: string;
  notes?: string | null;
  notesContent: ReactNode;
  notesPath?: string;
  notesEmptyLabel?: string;
}) {
  const t = useT();
  const editing = useArticleEdit();
  const [expanded, setExpanded] = useState(false);
  const hasNotes = !!notes?.trim();
  const canEditNotes = editing !== null && !!notesPath;
  const showToggle = hasNotes || canEditNotes;
  const showPanel = expanded && showToggle;

  const toggle = showToggle && (
    <ExpandButton
      isExpanded={expanded}
      onToggle={() => setExpanded(!expanded)}
      variant="inline"
      label={label}
      className="theme-dose-notes-toggle theme-accent-emphasis"
      ariaLabel={
        expanded
          ? t("Collapse {{label}} notes", { label: ariaLabelBase })
          : t("Expand {{label}} notes", { label: ariaLabelBase })
      }
      ariaControls={panelId}
    />
  );

  return (
    <div className="mt-3">
      <div
        className={cn(
          "theme-dose-detail-shell overflow-hidden rounded-control",
          showPanel &&
            "ring-1 ring-[var(--theme-frosted-control-on-panel-hover-border)]",
        )}
      >
        <div
          className={cn(
            "theme-dose-detail-row relative flex items-center justify-between rounded-control px-3 py-1.5 text-sm",
            showPanel && "rounded-b-none",
          )}
        >
          <span className="theme-text-secondary font-medium">
            {toggle || label}
          </span>{" "}
          <div className="min-w-0">
            <span className="theme-text-primary tabular-nums">
              {valuePath ? (
                <EditableValue
                  emptyLabel={valueEmptyLabel}
                  label="{{label}}"
                  labelValues={{ label: ariaLabelBase }}
                  path={valuePath}
                  value={value}
                >
                  {valueContent}
                </EditableValue>
              ) : (
                valueContent
              )}
            </span>
          </div>
        </div>
        {showToggle && (
          <div
            id={panelId}
            hidden={!showPanel}
            className={cn(
              "theme-dose-detail-expanded px-3 py-2",
              showPanel && "theme-reveal-enter",
            )}
          >
            {notesPath ? (
              <EditableValue
                as="div"
                emptyLabel={notesEmptyLabel}
                label="{{label}} notes"
                labelValues={{ label: ariaLabelBase }}
                path={notesPath}
                value={notes ?? ""}
              >
                {notesContent}
              </EditableValue>
            ) : (
              notesContent
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function DoseTiersTable({
  route,
  routeIndex,
  bioavailabilityContent,
  bioavailabilityNotesContent,
  notesContent,
}: {
  route: DosageRoute;
  routeIndex?: number;
  bioavailabilityContent: ReactNode;
  bioavailabilityNotesContent: ReactNode;
  notesContent: ReactNode;
}) {
  const t = useT();
  const locale = useUiLocale();
  const editing = useArticleEdit();
  const hasNotes = !!route.notes?.trim();
  const routeId = route.route.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const routeLabel = formatRouteLabel(t, route.route);
  const routePath =
    typeof routeIndex === "number" ? `dosage.routes[${routeIndex}]` : null;
  const field = useEditSlots()?.field;
  const canEdit = editing !== null && routePath !== null;

  return (
    <>
      <div
        role="table"
        aria-label={t("Dosage")}
        className="theme-dose-table space-y-1.5"
      >
        {DOSE_TIERS.map(({ key, label }) => {
          const range =
            route.dose_ranges[key as keyof typeof route.dose_ranges];
          const value = formatDose(range, key === "threshold", locale);
          if (value === "N/A" && !canEdit) return null;
          return (
            <div
              key={key}
              role="row"
              className="theme-dose-tier-row relative overflow-hidden rounded-control px-3 py-1.5 text-sm"
            >
              <div
                aria-hidden="true"
                data-dose-tier={key}
                className="pointer-events-none absolute bottom-0 start-0 top-0 rounded-s-control"
              />
              <div className="relative flex items-center justify-between gap-3">
                <span role="rowheader" className="theme-text-secondary font-medium">
                  {t(label)}
                </span>{" "}
                <span role="cell" className="theme-dose-value theme-text-primary tabular-nums">
                  {canEdit ? (
                    <EditableRange kind="dose" path={`${routePath}.dose_ranges.${key}`}
                      bounds={range} route={routeLabel} label={t(label)}>
                      {value}
                    </EditableRange>
                  ) : (
                    field?.(`${routePath}.dose_ranges.${key}`, value) ?? value
                  )}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      {routeHasBioavailability(route) || canEdit ? (
        <ExpandableNoteRow
          ariaLabelBase={t("{{route}} bioavailability", { route: routeLabel })}
          label={t("Bioavailability")}
          notes={route.bioavailability_notes}
          notesEmptyLabel="Add bioavailability notes"
          notesPath={
            routePath ? `${routePath}.bioavailability_notes` : undefined
          }
          panelId={`dosage-${routeId}-bioavailability-notes`}
          value={route.bioavailability ?? ""}
          valueContent={bioavailabilityContent}
          notesContent={bioavailabilityNotesContent}
          valueEmptyLabel="Add bioavailability"
          valuePath={routePath ? `${routePath}.bioavailability` : undefined}
        />
      ) : null}
      {hasNotes || canEdit ? (
        <div className="mt-3">
          <p className="theme-text-muted whitespace-pre-line text-xs">
            {routePath ? (
              <EditableValue
                emptyLabel="Add dosage notes"
                label="{{route}} dosage notes"
                labelValues={{ route: routeLabel }}
                path={`${routePath}.notes`}
                value={route.notes ?? ""}
              >
                {notesContent}
              </EditableValue>
            ) : (
              notesContent
            )}
          </p>
        </div>
      ) : null}
    </>
  );
}

export interface DurationPanelViewProps {
  route: DurationRoute;
  routeIndex?: number;
  citationMarker: ReactNode;
  halfLifeContent: ReactNode;
  halfLifeNotesContent: ReactNode;
  headerAction?: ReactNode;
}

export function DurationPanelView({
  route,
  routeIndex,
  citationMarker,
  halfLifeContent,
  halfLifeNotesContent,
  headerAction,
}: DurationPanelViewProps) {
  const t = useT();
  const locale = useUiLocale();
  const editing = useArticleEdit();
  const routeId = route.route.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const routeLabel = formatRouteLabel(t, route.route);
  const routePath =
    typeof routeIndex === "number" ? `duration.routes[${routeIndex}]` : null;
  const field = useEditSlots()?.field;
  const canEdit = editing !== null && routePath !== null;

  return (
    <div className="theme-dose-duration-panel rounded-card p-4">
      <div className="mb-3 flex min-h-7 items-center justify-between gap-2">
        <h3 className="theme-text-primary flex items-center gap-2 text-sm font-semibold">
          <Icon
            icon="lucide:chart-line"
            size={20}
            className="theme-accent-emphasis"
          />
          {t("Duration")}
          {citationMarker}
        </h3>
        {headerAction}
      </div>
      <div
        role="table"
        aria-label={t("Duration")}
        className="theme-dose-table space-y-1.5"
      >
        {DURATION_STAGES.map(({ key, label }) => {
          const stage = route.stages[key as keyof typeof route.stages];
          const value = formatDuration(t, stage, locale);
          if (value === "N/A" && !canEdit) return null;
          return (
            <div
              key={key}
              role="row"
              data-stage={key}
              className="theme-duration-stage-row flex items-center justify-between gap-3 rounded-control px-3 py-1.5 text-sm"
            >
              <span role="rowheader" className="theme-text-secondary font-medium">
                {t(label)}
              </span>{" "}
              <span role="cell" className="theme-dose-value theme-text-primary tabular-nums">
                {canEdit ? (
                  <EditableRange kind="duration" path={`${routePath}.stages.${key}`}
                    bounds={stage} route={routeLabel} label={t(label)}>
                    {value}
                  </EditableRange>
                ) : (
                  field?.(`${routePath}.stages.${key}`, value) ?? value
                )}
              </span>
            </div>
          );
        })}
      </div>
      {routeHasHalfLife(route) || canEdit ? (
        <ExpandableNoteRow
          ariaLabelBase={t("{{route}} half-life", { route: routeLabel })}
          label={t("Half-life")}
          notes={route.half_life_notes}
          notesEmptyLabel="Add half-life notes"
          notesPath={routePath ? `${routePath}.half_life_notes` : undefined}
          panelId={`duration-${routeId}-half-life-notes`}
          value={route.half_life ?? ""}
          valueContent={halfLifeContent}
          notesContent={halfLifeNotesContent}
          valueEmptyLabel="Add half-life"
          valuePath={routePath ? `${routePath}.half_life` : undefined}
        />
      ) : null}
    </div>
  );
}
