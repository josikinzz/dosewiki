import {
  SafetyBanner,
  SafetyBannerPoints,
  SafetyBannerTitle,
} from "@/components/ui/safety-banner";
import { cn } from "@/lib/utils";
import type { WarningBannerPreset } from "@/data/substanceWarningBanners";
import type { Translate } from "@/i18n/messages";

export interface SubstanceWarningBannersProps {
  banners: WarningBannerPreset[];
  iconSize?: number;
  className?: string;
}

export function SubstanceWarningBannersMarkup({
  banners,
  iconSize,
  className,
  t,
}: SubstanceWarningBannersProps & { t: Translate }) {
  if (banners.length === 0) return null;

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {banners.map((preset) => (
        <SafetyBanner
          key={preset.key}
          variant={preset.tone}
          icon={preset.icon}
          iconSize={iconSize}
        >
          <SafetyBannerTitle severityLabel={t(preset.severityLabel)} tone={preset.tone}>
            {t(preset.headline)}
          </SafetyBannerTitle>
          <SafetyBannerPoints points={preset.points.map((point) => t(point))} />
        </SafetyBanner>
      ))}
    </div>
  );
}
