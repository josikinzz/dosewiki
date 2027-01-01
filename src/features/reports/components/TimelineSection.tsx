import { memo } from "react";
import { msg, type Translate } from "@/i18n/messages";
import { Icon, type IconName } from "@/components/common/Icon";
import type { TimelineEntry } from "@/types/tripReport";
import { ReportProse } from "./ReportProse";

type TimelinePhase = "onset" | "peak" | "offset";

interface TimelineSectionProps {
  phase: TimelinePhase;
  entries: TimelineEntry[];
  t: Translate;
  id?: string;
}

const PHASE_CONFIG: Record<TimelinePhase, {
  label: string;
  icon: IconName;
  timeColor: string;
  dotColor: string;
}> = {
  onset: {
    label: msg("Onset"),
    icon: "lucide:sunrise",
    timeColor: "theme-report-phase-onset-text",
    dotColor: "theme-report-phase-onset-dot",
  },
  peak: {
    label: msg("Peak"),
    icon: "lucide:sun",
    timeColor: "theme-report-phase-peak-text",
    dotColor: "theme-report-phase-peak-dot",
  },
  offset: {
    label: msg("Offset"),
    icon: "lucide:sunset",
    timeColor: "theme-report-phase-offset-text",
    dotColor: "theme-report-phase-offset-dot",
  },
};

export const TimelineSection = memo(function TimelineSection({
  phase,
  entries,
  t,
  id,
}: TimelineSectionProps) {
  if (entries.length === 0) {
    return null;
  }

  const config = PHASE_CONFIG[phase];

  return (
    <section className="relative">
      <h2 id={id} className={`theme-navigation-target relative flex scroll-mt-[calc(var(--theme-header-height,4.25rem)+0.75rem)] items-center gap-2.5 rounded-control text-xl font-bold tracking-tight ${config.timeColor}`}>
        <span className={`theme-report-rail-marker absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full ${config.dotColor}`} />
        <Icon icon={config.icon} size={24} />
        {t(config.label)}
      </h2>
      <ol data-report-timeline className="mt-5 flex flex-col gap-8">
        {entries.map((entry, index) => (
          <li key={`${phase}-${index}`} data-report-timeline-entry className="relative flex flex-col gap-1.5">
            <span className={`theme-report-rail-marker theme-report-rail-marker-sm absolute top-[0.45rem] h-2 w-2 rounded-full ${config.dotColor}`} />
            {entry.time ? (
              <p className={`font-mono text-xs font-medium ${config.timeColor}`}>
                {entry.time}
              </p>
            ) : null}
            <ReportProse content={entry.description} />
          </li>
        ))}
      </ol>
    </section>
  );
});
