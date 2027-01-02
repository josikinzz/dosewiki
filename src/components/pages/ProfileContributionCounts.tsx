"use client";

import { focusRingClassName } from "@/components/ui/surface";
import { useT } from "@/i18n/client";
import { msg } from "@/i18n/messages";
import { cn } from "@/lib/utils";
import { PROFILE_SECTION_IDS } from "./profileSections";

export interface ProfileContributionTotals {
  replications?: number;
  effectArticles?: number;
  reviewedArticles?: number;
  tripReports?: number;
  history?: number;
}

const COUNT_LABELS: Record<keyof ProfileContributionTotals, { one: string; many: string }> = {
  tripReports: { one: msg("{{count}} experience report"), many: msg("{{count}} experience reports") },
  effectArticles: { one: msg("{{count}} effect article"), many: msg("{{count}} effect articles") },
  replications: { one: msg("{{count}} replication"), many: msg("{{count}} replications") },
  reviewedArticles: { one: msg("{{count}} reviewed article"), many: msg("{{count}} reviewed articles") },
  history: { one: msg("{{count}} recent edit"), many: msg("{{count}} recent edits") },
};

const COUNT_ORDER = ["tripReports", "effectArticles", "replications", "reviewedArticles", "history"] as const;

export function ProfileContributionCounts({
  totals,
  name,
  align = "start",
  className,
}: {
  totals: ProfileContributionTotals;
  name: string;
  align?: "start" | "center";
  className?: string;
}) {
  const t = useT();
  const items = COUNT_ORDER.flatMap((key) => {
    const count = totals[key] ?? 0;
    if (count <= 0) return [];
    const label = COUNT_LABELS[key];
    return [{ key, href: `#${PROFILE_SECTION_IDS[key]}`, text: t(count === 1 ? label.one : label.many, { count: count.toLocaleString("en-US") }) }];
  });
  if (items.length === 0) return null;

  return (
    <nav aria-label={t("{{name}} contributions", { name })} className={className}>
      <ul className={cn("flex list-none flex-wrap gap-x-1 gap-y-1", align === "center" ? "justify-center" : "-ml-0.5")}>
        {items.map((item, index) => (
          <li key={item.key} className="theme-text-muted inline-flex items-center text-sm">
            {index > 0 ? <span aria-hidden="true" className="me-1 opacity-60">·</span> : null}
            <a
              href={item.href}
              className={cn(
                "inline-flex min-h-8 items-center rounded px-0.5 font-medium tabular-nums text-dose-accent-strong underline decoration-[color-mix(in_srgb,currentColor_35%,transparent)] decoration-1 underline-offset-2 hover:decoration-current",
                focusRingClassName,
              )}
            >
              {item.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
