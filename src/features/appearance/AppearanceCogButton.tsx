import { Icon } from "@/components/common/Icon";
import { cn } from "@/lib/utils";
import type { AppearanceAxesRows } from "./AppearanceAxes";

export type AppearanceCogRows = AppearanceAxesRows & {
  showMoreSettings: boolean;
};

export interface AppearanceCogButtonProps {
  className?: string;
  iconSize?: number;
  alignOffset?: number;
  sideOffset?: number;
}

export function appearanceCogButtonClassName(className?: string): string {
  return cn(
    "group theme-header-icon-button theme-focus-ring inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors",
    className,
  );
}

export function AppearanceCogIcon({ iconSize = 28 }: { iconSize?: number }) {
  return (
    <Icon
      icon="lucide:cog"
      size={iconSize}
      className="transition-transform duration-[180ms] ease-out group-hover:rotate-45 group-data-[state=open]:rotate-90 motion-reduce:transition-none"
    />
  );
}
