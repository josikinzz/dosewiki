import type { WarningBannerPreset, WarningBannerTarget } from "@/data/substanceWarningBanners";
import type { ConfirmRequest } from "@/features/dev/components";

export type EnablementChange = {
  action: "enable" | "disable";
  slugs: string[];
};

export type EnablementPlan = {
  nextSlugs: string[];
  summary: string;
  request: Omit<ConfirmRequest, "onConfirm">;
};

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function planEnablementChange(
  preset: WarningBannerPreset,
  change: EnablementChange,
  targets: readonly WarningBannerTarget[],
  { dirty }: { dirty: boolean },
): EnablementPlan {
  const titleOf = (slug: string) =>
    targets.find((target) => target.slug === slug)?.title || slug;
  const count = change.slugs.length;
  const first = change.slugs[0];
  const firstTitle = titleOf(first);
  const affected = change.slugs.map((slug) => {
    const title = titleOf(slug);
    return title === slug ? slug : `${title} (${slug})`;
  });
  const adding = change.action === "enable";
  const nextSlugs = adding
    ? [...new Set([...preset.enabledSlugs, ...change.slugs])]
    : preset.enabledSlugs.filter((slug) => !change.slugs.includes(slug));
  const target = count === 1 ? firstTitle : plural(count, "substance");
  const effect = !preset.enabled
    ? "Readers see no change. This preset is off. Switch on Enabled in Presets and publish to activate it."
    : preset.allSubstances
      ? "Readers see no change. Sitewide scope overrides this list."
      : "This changes the saved list immediately. Article priority determines which warnings appear.";
  const draftNote = dirty ? " Unsaved edits stay in this tab." : "";
  return {
    nextSlugs,
    summary: adding
      ? `Added ${target} to the ${preset.key} list.`
      : `Removed ${target} from the ${preset.key} list.`,
    request: {
      title: adding
        ? `Add ${target} to the ${preset.key} list?`
        : `Remove ${target} from the ${preset.key} list?`,
      description: effect + draftNote,
      confirmLabel: adding ? "Add to list" : "Remove from list",
      destructive: !adding,
      affected: count > 1 ? affected : undefined,
      affectedLabel: adding ? "Add to list" : "Remove from list",
    },
  };
}
