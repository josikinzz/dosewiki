import { memo } from "react";
import { Icon, type IconName } from "./Icon";
import { cn } from "@/lib/utils";

interface SectionHeaderProps {
  icon: IconName;
  title: string;
  className?: string;
  /** Names the enclosing section through `aria-labelledby`. */
  headingId?: string;
}

export const SectionHeader = memo(function SectionHeader({
  icon,
  title,
  className,
  headingId,
}: SectionHeaderProps) {
  return (
    <div className={cn("flex items-center gap-4", className)}>
      <div className="relative min-w-0">
        <h2 id={headingId} className="type-section-title relative flex items-center gap-4 text-[var(--theme-section-heading)] wrap-anywhere">
          <Icon icon={icon} className="h-7 w-7 shrink-0 sm:h-8 sm:w-8" />
          {title}
        </h2>
      </div>
      <div className="h-px flex-1 bg-[image:var(--theme-horizontal-divider-image)]" />
    </div>
  );
});
