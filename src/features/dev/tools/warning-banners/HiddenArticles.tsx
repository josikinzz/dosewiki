import { Button } from "@/components/ui/button";
import type { WarningBannerTarget } from "@/data/substanceWarningBanners";
import type { CapSuppression } from "./bannerCoverage";
import { countNoun } from "./bannerLabels";

export function HiddenArticles({
  capped, presetKey, targets, onInspect,
}: {
  capped: CapSuppression;
  presetKey?: string;
  targets: WarningBannerTarget[];
  onInspect: (slug: string) => void;
}) {
  const slugs = presetKey ? capped.byKey.get(presetKey) : capped.slugs;
  if (!slugs?.length) return null;
  const uncertain = slugs.some((slug) => capped.uncertain.has(slug));
  return (
    <details className="text-dose-warning px-2.5 text-sm">
      <summary className="theme-focus-ring cursor-pointer py-1.5 [@media(pointer:coarse)]:min-h-11">
        {uncertain ? "Potentially hidden" : "Hidden"} by the cap on {countNoun(slugs.length, "article")}
        {presetKey && <span className="sr-only"> for {presetKey}</span>}
      </summary>
      <div className="flex max-h-48 flex-wrap gap-1 overflow-y-auto pb-2">
        {slugs.map((slug) => (
          <Button key={slug} type="button" variant="outline" size="sm" onClick={() => onInspect(slug)}>
            {targets.find((target) => target.slug === slug)?.title || slug}
            {capped.uncertain.has(slug) && " · Unverified"}
            <span className="sr-only"> · Inspect coverage{presetKey && ` for ${presetKey}`}</span>
          </Button>
        ))}
      </div>
    </details>
  );
}
