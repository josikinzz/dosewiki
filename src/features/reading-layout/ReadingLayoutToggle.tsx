"use client";

import { Icon } from "@/components/common/Icon";
import { msg, useT } from "@/i18n/client";
import { cn } from "@/lib/utils";
import {
  setReadingLayout,
  useReadingLayoutState,
  type ReadingLayout,
  type ReadingLayoutPreset,
} from "./readingLayoutStore";

const OPTIONS: readonly {
  value: ReadingLayoutPreset;
  icon: string;
  label: string;
}[] = [
  {
    value: "guide",
    icon: "lucide:briefcase-medical",
    label: msg("Safety first"),
  },
  {
    value: "reference",
    icon: "lucide:graduation-cap",
    label: msg("Facts first"),
  },
];

const ACTIVE_LABELS: Record<ReadingLayout, string> = {
  guide: msg("Safety first"),
  reference: msg("Facts first"),
  custom: msg("Your order"),
};

export function ReadingLayoutToggle({
  placement,
}: {
  placement: "sidebar" | "article";
}) {
  const t = useT();
  const { layout } = useReadingLayoutState();

  return (
    <div
      className={cn(
        "theme-reading-layout",
        placement === "sidebar"
          ? "theme-reading-layout-sidebar"
          : "theme-reading-layout-article",
      )}
      data-nosnippet
    >
      <div
        className="theme-reading-layout-seg"
        role="group"
        aria-label={t("Section order")}
      >
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className="theme-focus-ring"
            aria-pressed={option.value === layout}
            aria-label={t(option.label)}
            title={t(option.label)}
            onClick={() => setReadingLayout(option.value)}
          >
            <Icon icon={option.icon} size={15} />
          </button>
        ))}
      </div>
      <span className="theme-text-faint theme-reading-layout-note">
        {t(ACTIVE_LABELS[layout])}
      </span>
    </div>
  );
}
