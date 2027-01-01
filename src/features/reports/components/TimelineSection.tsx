import { memo } from "react";
import { msg, type Translate } from "@/i18n/messages";
import { Icon, type IconName } from "@/components/common/Icon";
import { isolateFact } from "@/components/i18n/bidi";
import type { TimelineEntry } from "@/types/tripReport";
import { localizedProseLocale } from "@server/translation/englishFallback";
import { ReportProse } from "./ReportProse";
import { REPORT_HEADING_CLASS } from "./TextSection";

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
      <h2 id={id} className={`${REPORT_HEADING_CLASS} theme-navigation-target relative scroll-mt-[calc(var(--theme-header-height,4.25rem)+1.75rem)] rounded-control ${config.timeColor}`}>
        <span className={`theme-report-rail-marker absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full ${config.dotColor}`} />
        <Icon icon={config.icon} size={24} />
        {t(config.label)}
      </h2>
      <ol data-report-timeline className="mt-5 flex flex-col gap-8">
        {entries.map((entry, index) => (
          <li key={`${phase}-${index}`} data-report-timeline-entry className="relative flex flex-col gap-1.5">
            <span className={`theme-report-rail-marker theme-report-rail-marker-sm absolute h-2 w-2 ${entry.time ? "top-1" : "top-[calc(0.84em-4px)]"} rounded-full ${config.dotColor}`} />
            {entry.time ? (
              <p className={`font-mono text-xs leading-4 font-medium ${config.timeColor}`}>
                {isolateFact(localizedProseLocale(), entry.time)}
              </p>
            ) : null}
            <ReportProse content={entry.description} />
          </li>
        ))}
      </ol>
    </section>
  );
});
