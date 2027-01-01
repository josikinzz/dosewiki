"use client";

import { useId, useState, type ReactNode } from "react";
import { ExpandButton } from "@/components/common/ExpandButton";
import { Icon } from "@/components/common/Icon";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { DosageRoute, SubstanceArticle } from "@/schema";
import {
  shownPlateauTiers,
  type PlateauTierKey,
} from "@/schema/substance/dosageDurationProjection";
import { useT, useUiLocale } from "@/i18n/client";
import { formatMeasurementQuantity } from "@/i18n/measurementUnits";
import { msg } from "@/i18n/messages";

import { DoseTiersTable } from "./dosageDurationPanels.client";
import { ArticleDisclaimer } from "./ArticleDisclaimer";
import { DOSAGE_PANEL_DISCLAIMER_FALLBACK } from "./articleDisclaimerCopy";

const PLATEAU_TIER_LABELS: Record<PlateauTierKey, string> = {
  first_plateau: msg("Plateau 1"),
  second_plateau: msg("Plateau 2"),
  third_plateau: msg("Plateau 3"),
  fourth_plateau: msg("Plateau 4"),
  fifth_plateau: msg("Plateau Sigma"),
};

function PlateauTiersTable({
  plateauDosing,
  effectsContent,
  notesContent,
}: {
  plateauDosing: NonNullable<SubstanceArticle["dosage"]["plateau_dosing"]>;
  effectsContent: Readonly<Record<string, ReactNode>>;
  notesContent: ReactNode;
}) {
  const t = useT();
  const locale = useUiLocale();
  const tableId = useId();
  const [expandedPlateau, setExpandedPlateau] = useState<string | null>(null);

  const togglePlateau = (key: string) => {
    setExpandedPlateau((previous) => (previous === key ? null : key));
  };

  const hasNotes = !!plateauDosing.notes?.trim();
  const tiers = shownPlateauTiers(plateauDosing);

  return (
    <>
      <div
        role="list"
        aria-label={t("Plateau")}
        className="theme-dose-table space-y-1.5"
      >
        {tiers.map(({ key, isSigma, hasDoseRange, plateau }) => {
          const label = PLATEAU_TIER_LABELS[key];
          const doseText = hasDoseRange
            ? plateau.max !== null
              ? formatMeasurementQuantity(
                  locale,
                  plateau.min === plateau.max ? `${plateau.min}` : `${plateau.min}–${plateau.max}`,
                  plateau.unit,
                )
              : formatMeasurementQuantity(locale, `${plateau.min}+`, plateau.unit)
            : t("via redosing");

          const hasEffects = !!plateau.effects?.trim();
          const isExpanded = expandedPlateau === key;
          const effectsPanelId = `plateau-${key.replace(/_/g, "-")}-effects-${tableId}`;

          return (
            <div
              key={key}
              role="listitem"
              className={cn(
                "theme-plateau-tier-shell overflow-hidden rounded-control",
                isExpanded &&
                  "ring-1 ring-[var(--theme-frosted-control-on-panel-hover-border)]",
              )}
            >
              <div
                className={cn(
                  "theme-plateau-tier-row relative flex items-center justify-between gap-3 overflow-hidden px-3 py-1.5 text-sm",
                  !isExpanded && "rounded-control",
                  !isExpanded &&
                    isSigma &&
                    "ring-1 ring-[var(--theme-semantic-danger-badge-border)]",
                )}
              >
                <div
                  aria-hidden="true"
                  data-plateau-tier={key}
                  className={cn(
                    "pointer-events-none absolute bottom-0 start-0 top-0",
                    !isExpanded && "rounded-s-control",
                  )}
                />
                <span
                  className={cn(
                    "relative font-medium",
                    isSigma
                      ? "text-[var(--theme-semantic-danger-badge-text)]"
                      : "theme-text-secondary",
                  )}
                >
                  {hasEffects ? (
                    <ExpandButton
                      isExpanded={isExpanded}
                      onToggle={() => togglePlateau(key)}
                      variant="inline"
                      label={t(label)}
                      className={cn(
                        "theme-dose-notes-toggle",
                        isSigma
                          ? "text-[var(--theme-semantic-danger-badge-text)]"
                          : "theme-accent-emphasis",
                      )}
                      ariaLabel={
                        isExpanded
                          ? t("Collapse {{label}} effects", { label: t(label) })
                          : t("Expand {{label}} effects", { label: t(label) })
                      }
                      ariaControls={effectsPanelId}
                    />
                  ) : (
                    t(label)
                  )}
                </span>{" "}
                <div className="relative">
                  <span
                    className={cn(
                      "theme-dose-value tabular-nums",
                      isSigma
                        ? "text-[var(--theme-semantic-danger-badge-text)]"
                        : "theme-text-primary",
                    )}
                  >
                    {doseText}
                  </span>
                </div>
              </div>
              {hasEffects && (
                <div
                  id={effectsPanelId}
                  hidden={!isExpanded}
                  className="theme-reveal-enter theme-plateau-tier-expanded px-3 py-2"
                >
                  <div className="theme-horizontal-divider -mx-3 -mt-2 mb-2 w-auto" />
                  <p
                    className={cn(
                      "text-xs leading-relaxed",
                      isSigma
                        ? "text-[var(--theme-semantic-danger-badge-text)]"
                        : "theme-text-muted",
                    )}
                  >
                    {effectsContent[key]}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {hasNotes && (
        <div className="mt-3">
          <p className="theme-text-muted whitespace-pre-line text-xs">
            {notesContent}
          </p>
        </div>
      )}
    </>
  );
}

export interface DosagePanelViewProps {
  route: DosageRoute;
  routeIndex?: number;
  plateauDosing?: SubstanceArticle["dosage"]["plateau_dosing"];
  disclaimer?: string;
  citationMarker: ReactNode;
  bioavailabilityContent: ReactNode;
  bioavailabilityNotesContent: ReactNode;
  notesContent: ReactNode;
  plateauEffectsContent: Readonly<Record<string, ReactNode>>;
  plateauNotesContent: ReactNode;
  headerAction?: ReactNode;
}

export function DosagePanelView({
  route,
  routeIndex,
  plateauDosing,
  disclaimer = DOSAGE_PANEL_DISCLAIMER_FALLBACK,
  citationMarker,
  bioavailabilityContent,
  bioavailabilityNotesContent,
  notesContent,
  plateauEffectsContent,
  plateauNotesContent,
  headerAction,
}: DosagePanelViewProps) {
  const t = useT();
  const [mode, setMode] = useState("traditional");
  return (
    <div className="theme-dose-duration-panel rounded-card p-4">
      <div className="mb-3 flex min-h-7 items-center justify-between gap-2">
        <h3 className="theme-text-primary flex items-center gap-2 text-sm font-semibold">
          <Icon
            icon="charm:chart-bar"
            size={20}
            className="theme-accent-emphasis"
          />
          {t("Dosage")}
          {citationMarker}
        </h3>
        {headerAction}
      </div>

      <ArticleDisclaimer text={disclaimer} />

      {plateauDosing ? (
        <Tabs value={mode} onValueChange={setMode} className="w-full">
          <TabsList className="theme-dosage-mode-tabs mb-3 h-auto p-1" aria-label={t("Dosage")}>
            <TabsTrigger
              value="traditional"
              className="theme-dosage-mode-tab min-h-8 px-3 py-1 text-xs duration-fast ease-out motion-reduce:transition-none [@media(pointer:coarse)]:min-h-11"
            >
              {t("Traditional")}
            </TabsTrigger>
            <TabsTrigger
              value="plateau"
              className="theme-dosage-mode-tab min-h-8 px-3 py-1 text-xs duration-fast ease-out motion-reduce:transition-none [@media(pointer:coarse)]:min-h-11"
            >
              {t("Plateau")}
            </TabsTrigger>
          </TabsList>
          <TabsContent
            value="traditional"
            forceMount
            hidden={mode !== "traditional"}
            className={
              mode === "traditional" ? "theme-tab-panel-enter" : undefined
            }
          >
            <DoseTiersTable
              route={route}
              routeIndex={routeIndex}
              bioavailabilityContent={bioavailabilityContent}
              bioavailabilityNotesContent={bioavailabilityNotesContent}
              notesContent={notesContent}
            />
          </TabsContent>
          <TabsContent
            value="plateau"
            forceMount
            hidden={mode !== "plateau"}
            className={mode === "plateau" ? "theme-tab-panel-enter" : undefined}
          >
            <PlateauTiersTable
              plateauDosing={plateauDosing}
              effectsContent={plateauEffectsContent}
              notesContent={plateauNotesContent}
            />
          </TabsContent>
        </Tabs>
      ) : (
        <DoseTiersTable
          route={route}
          routeIndex={routeIndex}
          bioavailabilityContent={bioavailabilityContent}
          bioavailabilityNotesContent={bioavailabilityNotesContent}
          notesContent={notesContent}
        />
      )}
    </div>
  );
}
