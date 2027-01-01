import { memo, type ReactNode } from "react";
import { msg, type Translate } from "@/i18n/messages";
import { SmartLink } from "@/components/common/SmartLink";
import { Icon } from "@/components/common/Icon";
import { isolateFact } from "@/components/i18n/bidi";
import type { TripReportSubject, TripReportSubstance } from "@/types/tripReport";
import { TOUCH_HALO_Y } from "@/components/ui/touchTargets";
import { formatDoseText, formatRouteText, statedValue } from "@/utils/factFormat";
import { substanceIconName } from "@/utils/josieIcons";
import { localizedProseLocale } from "@server/translation/englishFallback";
import { reportSubstanceHref } from "../domain/tripReportIndex";

interface ReportDossierProps {
  subject: TripReportSubject;
  substances: TripReportSubstance[];
  t: Translate;
  substanceLinks?: Record<string, string>;
}

interface FieldConfig {
  key: keyof TripReportSubject;
  label: string;
}

const FIELD_CONFIG: FieldConfig[] = [
  { key: "age", label: msg("Age") },
  { key: "gender", label: msg("Gender") },
  { key: "height", label: msg("Height") },
  { key: "weight", label: msg("Weight") },
  { key: "medications", label: msg("Medications") },
  { key: "setting", label: msg("Setting") },
];

/** "150lbs" and "182cm" read "150 lbs" and "182 cm", like the doses beside them. */
function formatSubjectValue(key: keyof TripReportSubject, raw: string | undefined): string | null {
  const value = statedValue(raw);
  if (!value) return null;
  if (key === "medications") return formatDoseText(value);
  return key === "height" || key === "weight" ? value.replace(/(\d)\s*(lbs?|kg|cm)\b/gi, "$1\u00a0$2") : value;
}

export const ReportDossier = memo(function ReportDossier({
  subject,
  substances,
  substanceLinks,
  t,
}: ReportDossierProps) {
  const locale = localizedProseLocale();
  const visibleFields = FIELD_CONFIG.flatMap(({ key, label }) => {
    const value = formatSubjectValue(key, subject[key]?.toString());
    return value ? [{ key, label, value }] : [];
  });

  const hasSubstances = substances.length > 0;

  if (!hasSubstances && visibleFields.length === 0 && !subject.pdf_url) {
    return null;
  }

  return (
    <section className="theme-report-dossier rounded-card px-4 py-3.5 sm:px-5">
      <div className="flex flex-col gap-3">
        {hasSubstances ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2 [@media(pointer:coarse)]:gap-y-4">
            {substances.map((substance, index) => {
              const href = reportSubstanceHref(substanceLinks, substance.name);
              const substanceIcon =
                (href ? substanceIconName(href) : undefined) ?? substanceIconName(substance.name) ?? "lucide:beaker";
              const dose = formatDoseText(substance.dose);
              const route = formatRouteText(substance.roa);
              const inner: ReactNode = (
                <>
                  <Icon icon={substanceIcon} size={16} className="theme-icon-accent mt-[0.15em] shrink-0" aria-hidden />
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    <span className="theme-text-primary min-w-0 font-semibold [overflow-wrap:anywhere]">{substance.name}</span>
                    {dose ? (
                      <span className="theme-text-secondary text-xs tabular-nums">{isolateFact(locale, dose)}</span>
                    ) : null}
                    {route ? (
                      <span className="theme-text-muted text-xs">{route}</span>
                    ) : null}
                  </span>
                </>
              );

              const baseClass =
                "theme-report-dossier-substance inline-flex min-w-0 max-w-full items-start gap-2 rounded-panel px-3 py-1 text-sm";

              return href ? (
                <SmartLink
                  key={`${substance.name}-${index}`}
                  href={href}
                  title={t("Read the {{substance}} article", { substance: substance.name })}
                  className={`${baseClass} ${TOUCH_HALO_Y} transition-shadow theme-focus-ring [@media(hover:hover)]:hover:shadow-[var(--theme-elevation-accent-ring)]`}
                >
                  {inner}
                  <Icon
                    icon="lucide:arrow-up-right"
                    size={14}
                    className="theme-icon-accent mt-[0.2em] shrink-0 opacity-70"
                  />
                </SmartLink>
              ) : (
                <span key={`${substance.name}-${index}`} className={baseClass}>
                  {inner}
                </span>
              );
            })}
          </div>
        ) : null}

        {visibleFields.length > 0 ? (
          <dl className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm">
            {visibleFields.map(({ key, label, value }) => (
              <div key={key} className="flex min-w-0 items-baseline gap-1.5">
                <dt className="theme-text-muted shrink-0 text-2xs font-semibold uppercase tracking-wider">{t(label)}</dt>
                <dd className="theme-text-secondary min-w-0 break-words">{isolateFact(locale, value)}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        {subject.pdf_url ? (
          <a
            href={subject.pdf_url}
            target="_blank"
            rel="noopener noreferrer"
            className={`theme-link-muted inline-flex w-fit items-center gap-2 text-sm font-medium theme-focus-ring ${TOUCH_HALO_Y}`}
          >
            <Icon icon="lucide:external-link" className="h-4 w-4" />
            {t("Subjective Effect Tracker PDF")}
            <span className="sr-only">{` (${t("opens in a new tab")})`}</span>
          </a>
        ) : null}
      </div>
    </section>
  );
});
