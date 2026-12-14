import { TOUCH_PILL } from "@/components/ui/touchTargets";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { stories } from "../registry";
import type { IntentFamily, StoryDef, StoryIntent } from "../registry/types";
import { KitLink } from "./KitLink";

const FAMILIES: { id: IntentFamily; label: string }[] = [
  { id: "chips", label: "Chips" },
  { id: "badges", label: "Badges" },
  { id: "pills", label: "Pills" },
  { id: "expand", label: "Disclosures" },
  { id: "dividers", label: "Dividers" },
  { id: "cards", label: "Cards" },
  { id: "surfaces", label: "Surfaces" },
];

const POLICY_DOC = "https://github.com/josikinzz/dosewiki/blob/main/docs/design/ui-kit.md";
const policies = new Map([
  ["#name-chips-and-pills", "Name chips and pills guide"],
  ["#disclosure", "Disclosure guide"],
  ["#dividers", "Dividers guide"],
]);
type GuideRow = { story: StoryDef; intent: StoryIntent };

export function intentRows(family: IntentFamily): GuideRow[] {
  return stories.flatMap((story) =>
    (story.intents ?? [])
      .filter((intent) => intent.family === family)
      .map((intent) => ({ story, intent })),
  );
}

export function IntentGuide() {
  return (
    <section id="which-one" tabIndex={-1} className="min-w-0 scroll-mt-[calc(var(--site-header-height)+4.5rem)] lg:scroll-mt-24">
      <h2 className="mb-4 text-lg font-semibold">Component guide</h2>
      <Tabs defaultValue="chips">
        <TabsList aria-label="Component family" className="flex-wrap justify-start rounded-card">
          {FAMILIES.map(({ id, label }) => (
            <TabsTrigger key={id} value={id} className="rounded-control">{label}</TabsTrigger>
          ))}
        </TabsList>
        {FAMILIES.map(({ id }) => {
          const rows = intentRows(id);
          const guides = new Set(rows.flatMap(({ intent }) => intent.policy ? [intent.policy] : []));
          return (
            <TabsContent key={id} value={id} className="mt-5">
              <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 sm:gap-y-3">
                {rows.map(({ story, intent }) => {
                  const example = typeof intent.example === "number"
                    ? story.examples[intent.example]
                    : typeof intent.example === "string"
                      ? story.examples.find(({ id }) => id === intent.example)
                      : story.examples[0];
                  return (
                    <li key={story.id + intent.need} className="flex min-w-0 flex-col items-start gap-2 sm:row-span-3 sm:grid sm:grid-rows-subgrid">
                      <KitLink
                        href={`#${example?.id ?? story.id}`}
                        className={`theme-focus-ring inline-flex items-center justify-self-start rounded-control text-sm font-semibold text-dose-accent-strong hover:underline [@media(pointer:coarse)]:min-w-11 ${TOUCH_PILL}`}
                      >
                        {intent.component ?? story.name}
                      </KitLink>
                      <p className="theme-text-secondary text-sm">{intent.need}</p>
                      {example && (!example.full || intent.component) ? (
                        <div className="flex max-w-full flex-wrap items-center gap-2 self-start text-sm">
                          {example.render()}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {Array.from(guides, (policy) => (
                <a
                  key={policy}
                  href={POLICY_DOC + policy}
                  target="_blank"
                  rel="noreferrer"
                  className={`theme-focus-ring theme-text-muted mt-3 inline-flex items-center rounded-control text-xs underline underline-offset-2 ${TOUCH_PILL}`}
                >
                  {policies.get(policy) ?? "UI kit guide"}
                </a>
              ))}
            </TabsContent>
          );
        })}
      </Tabs>
    </section>
  );
}
