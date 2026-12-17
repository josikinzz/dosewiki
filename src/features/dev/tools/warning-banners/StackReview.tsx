import type { WarningBannerPreset, WarningBannerTarget } from "@/data/substanceWarningBanners";
import { compareStacks, type ArticleChecks } from "./bannerCoverage";

type Props = {
  presets: WarningBannerPreset[];
  proposed: WarningBannerPreset;
  targets: WarningBannerTarget[];
  checks: ArticleChecks;
  slugs?: string[];
};

export function StackReview({ presets, proposed, targets, checks, slugs }: Props) {
  const saved = presets.find(({ key }) => key === proposed.key);
  const sitewide = !slugs && (saved?.allSubstances || proposed.allSubstances);
  const titles = new Map(targets.map(({ slug, title }) => [slug, title || slug]));
  const affected = new Set(slugs ?? [
    ...(sitewide ? titles.keys() : []),
    ...(saved?.enabledSlugs ?? []),
    ...proposed.enabledSlugs,
  ]);
  if (!sitewide && !affected.size) return null;

  // Group identical outcomes so a sitewide change doesn't bury a single displacement.
  const groups = new Map<string, { names: string[]; stack: ReturnType<typeof compareStacks>; note: string }>();
  for (const slug of affected) {
    const check = checks.get(slug);
    const stack = compareStacks(presets, proposed, slug, check);
    const add = (result: typeof stack, note: string) => {
      const id = JSON.stringify([result, note]);
      const group = groups.get(id) ?? { names: [], stack: result, note };
      group.names.push(titles.get(slug) ?? slug);
      groups.set(id, group);
    };
    if (stack.uncertain) {
      add(stack, "Unverified · without citation disclaimer");
      add(compareStacks(presets, proposed, slug, true), "Unverified · with citation disclaimer");
    } else {
      add(stack, !titles.has(slug) || check === null ? "Unverified · article unavailable" : "");
    }
  }

  return (
    <section aria-label="Article warnings" className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
      <h4 className="theme-text-primary font-semibold">Article warnings</h4>
      {sitewide && !targets.length ? (
        <p className="text-dose-warning">Unverified · the article list is unavailable. Sitewide changes may displace other warnings.</p>
      ) : null}
      <div className="max-h-[35dvh] space-y-3 overflow-y-auto">
        {[...groups.values()].sort((a, b) => b.stack.displaced.length - a.stack.displaced.length).map(({ names, stack, note }, index) => (
          <div key={index} className="theme-text-secondary space-y-0.5">
            {names.length > 4 ? (
              <details>
                <summary className="theme-accent-heading cursor-pointer [@media(pointer:coarse)]:min-h-11">{names.length} articles</summary>
                {names.join(", ")}
              </details>
            ) : <p className="theme-text-primary font-medium">{names.join(", ")}</p>}
            {note && <p className="text-dose-warning">{note}</p>}
            {stack.displaced.length > 0 && (
              <p className="text-dose-warning font-medium">Displaced by {proposed.key} · {stack.displaced.join(", ")}</p>
            )}
            {stack.hidden && <p className="text-dose-warning">{proposed.key} is hidden by the banner cap.</p>}
            {stack.excluded && <p>The citation disclaimer replaces {proposed.key}.</p>}
            <p>Current · {stack.current.join(" → ") || "None"}</p>
            <p>Proposed · {stack.visible.join(" → ") || "None"}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
