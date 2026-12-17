"use client";

import { DevToolSection } from "@/features/dev/pages/DevToolSection";
import type { ReactNode } from "react";

import {
  MAX_BANNERS_PER_ARTICLE,
  WARNING_BANNER_TONES,
  type WarningBannerTarget,
  type WarningBannerTone,
} from "@/data/substanceWarningBanners";
import {
  EditorNavTabs,
  LoadErrorState,
} from "@/features/dev/components";
import { cn } from "@/lib/utils";
import type { BannerCoverage, CapSuppression } from "./bannerCoverage";
import { countNoun, TONE_LABEL } from "./bannerLabels";
import { HiddenArticles } from "./HiddenArticles";
import { CoverageView, type CoverageViewProps } from "./CoverageView";
import { PresetsView, type PresetsViewProps } from "./PresetsView";

const TONE_CHIP_CLASS: Record<WarningBannerTone, string> = {
  danger: "theme-semantic-danger-badge",
  unsafe: "theme-semantic-unsafe-badge",
  caution: "theme-semantic-caution-badge",
};

const TONE_INK_CLASS: Record<WarningBannerTone, string> = {
  danger: "text-dose-danger-badge",
  unsafe: "text-dose-unsafe-badge",
  caution: "text-dose-caution-badge",
};

function CoverageReadout({
  coverage,
  targetCount,
}: {
  coverage: BannerCoverage;
  targetCount: number;
}) {
  const nothingLive = coverage.listed.size === 0 && coverage.sitewide === 0;
  const corpus = targetCount > 0 ? `of ${countNoun(targetCount, "substance")}` : "substances";

  return (
    <div className="space-y-2.5">
      <p className="type-meta-label theme-text-muted">Configured scope · enabled presets</p>
      <dl
        aria-label="Configured scope of enabled presets by tone"
        className="grid grid-cols-3 divide-x divide-dose-divider rounded-card border border-dose-border"
      >
        {WARNING_BANNER_TONES.map((tone) => {
          const reach = coverage.byTone[tone];
          const sitewide = reach.sitewide > 0;
          const count = reach.listed.size;
          return (
            <div key={tone} data-tone={tone} className="min-w-0 space-y-1.5 px-3 py-3 sm:px-4">
              <dt>
                <span className={cn("type-chip-label inline-flex h-5 items-center rounded-pill px-2", TONE_CHIP_CLASS[tone])}>
                  {TONE_LABEL[tone]}
                </span>
              </dt>
              <dd className="flex flex-wrap items-baseline gap-x-1.5">
                <span
                  className={cn(
                    "font-display text-2xl font-semibold leading-none tabular-nums",
                    sitewide || count > 0 ? TONE_INK_CLASS[tone] : "theme-text-faint",
                  )}
                >
                  {sitewide ? reach.sitewide : count}
                </span>
                <span className="theme-text-secondary text-xs sm:text-sm">
                  {sitewide ? `sitewide preset${reach.sitewide === 1 ? "" : "s"}` : corpus}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="theme-text-secondary max-w-[75ch] text-sm">
        {nothingLive
          ? "No enabled preset has an assignment."
          : `${countNoun(coverage.listed.size, "substance")} on enabled lists · ${countNoun(coverage.sitewide, "sitewide preset")}.`}
        {` Articles show up to ${MAX_BANNERS_PER_ARTICLE} warnings in priority order.`}
      </p>
    </div>
  );
}

export type WarningBannersStudioViewMode = "presets" | "coverage";

type WarningBannersStudioViewProps = {
  presetCount: number;
  capped: CapSuppression;
  targets: WarningBannerTarget[];
  targetsError: string | null;
  coverage: BannerCoverage;
  view: WarningBannersStudioViewMode;
  confirmDialog: ReactNode;
  onRetryTargets: () => void;
  onViewChange: (view: WarningBannersStudioViewMode) => void;
  presetsProps: PresetsViewProps;
  coverageProps: CoverageViewProps;
};

export function WarningBannersStudioView({
  presetCount,
  capped,
  targets,
  targetsError,
  coverage,
  view,
  confirmDialog,
  onRetryTargets,
  onViewChange,
  presetsProps,
  coverageProps,
}: WarningBannersStudioViewProps) {
  return (
    <div>
      <DevToolSection
        tool="banners"
        description="Manage warnings at the top of substance articles. Assign presets by substance or sitewide. Classes help you search."
      >
        <CoverageReadout coverage={coverage} targetCount={targets.length} />
        <HiddenArticles capped={capped} targets={targets} onInspect={presetsProps.onInspectCoverage} />
        {!coverageProps.targetsLoaded || targetsError ? (
          <p className="theme-text-muted text-sm">Article visibility unverified until the substance list loads.</p>
        ) : null}

        {targetsError ? (
          <LoadErrorState
            what="the substance list"
            message={`${targetsError} Substance search and the Coverage list stay empty until it loads.`}
            onRetry={onRetryTargets}
          />
        ) : null}

        <EditorNavTabs
          label="Banners views"
          value={view}
          onChange={(next) => onViewChange(next === "coverage" ? "coverage" : "presets")}
          options={[
            { value: "presets", label: "Presets", icon: "lucide:layers", badge: presetCount },
            { value: "coverage", label: "Coverage", icon: "lucide:list-checks" },
          ]}
        />

        <div className="pt-1">
          {view === "presets" ? <PresetsView {...presetsProps} /> : <CoverageView {...coverageProps} />}
        </div>
      </DevToolSection>

      {confirmDialog}
    </div>
  );
}
