import { IndexCard, IndexCardList, IndexCardListItem } from "@/components/common/IndexCard";
import { getCategoryIcon } from "@/data/config/categoryIcons";
import { publicHref } from "@/utils/publicHref";
import { slugify } from "@/utils/slug";
import {
  INDEX_PANEL_MASONRY_ITEM_CLASS_NAME,
  INDEX_PANEL_STACK_CLASS_NAME,
  IndexPanelGrid,
  IndexPanelMasonry,
} from "@/components/common/IndexPanelLayout";

import type { StoryDef } from "../registry/types";

const EXAMPLES = {
  stimulant: { title: "Stimulant", items: ["Caffeine", "Methylphenidate"] },
  psychedelic: { title: "Psychedelic", items: ["2C-B", "DMT", "LSD", "Mescaline"] },
  dissociative: { title: "Dissociative", items: ["Ketamine", "Nitrous", "PCP"] },
};

function ExampleCard({ group }: { group: keyof typeof EXAMPLES }) {
  const { title, items } = EXAMPLES[group];
  return (
    <IndexCard
      title={title}
      titleHref={publicHref.category(group)}
      icon={getCategoryIcon(group)}
      count={items.length}
      copySections={[{ items }]}
    >
      <IndexCardList>
        {items.map((label) => (
          <IndexCardListItem key={label} label={label} href={publicHref.substance(slugify(label))} />
        ))}
      </IndexCardList>
    </IndexCard>
  );
}

export const indexPanelLayoutStory: StoryDef = {
  id: "index-panel-layout",
  name: "Index panel layout",
  tier: "common",
  status: "stable",
  summary:
    "The column scaffolds behind the substances / effects / reports index panels (a balanced masonry of CSS columns, and a fixed responsive grid) plus the shared spacing constants.",
  source: "src/components/common/IndexPanelLayout.tsx",
  importLine:
    'import { IndexPanelGrid, IndexPanelMasonry } from "@/components/common/IndexPanelLayout";',
  exports: [
    "IndexPanelMasonry",
    "IndexPanelGrid",
    "INDEX_PANEL_STACK_CLASS_NAME",
    "INDEX_PANEL_MASONRY_ITEM_CLASS_NAME",
  ],
  examples: [
    {
      label: "IndexPanelGrid",
      note: "320px panels, capped by available width, with a single column below 640px. Sparse groups do not stretch.",
      full: true,
      render: () => (
        <div className="w-full">
          <IndexPanelGrid columns={3}>
            <ExampleCard group="stimulant" />
            <ExampleCard group="psychedelic" />
            <ExampleCard group="dissociative" />
          </IndexPanelGrid>
        </div>
      ),
    },
    {
      label: "IndexPanelMasonry",
      note: "CSS-columns masonry at the same 320px panel width. Apply INDEX_PANEL_MASONRY_ITEM_CLASS_NAME to each child so it does not break across columns.",
      full: true,
      render: () => (
        <div className="w-full">
          <IndexPanelMasonry>
            <div className={INDEX_PANEL_MASONRY_ITEM_CLASS_NAME}>
              <ExampleCard group="psychedelic" />
            </div>
            <div className={INDEX_PANEL_MASONRY_ITEM_CLASS_NAME}>
              <ExampleCard group="stimulant" />
            </div>
            <div className={INDEX_PANEL_MASONRY_ITEM_CLASS_NAME}>
              <ExampleCard group="dissociative" />
            </div>
          </IndexPanelMasonry>
        </div>
      ),
    },
    {
      label: "Stack class",
      note: "INDEX_PANEL_STACK_CLASS_NAME is the single-column stack used inside each grid column.",
      full: true,
      render: () => (
        <div className="w-full max-w-sm">
          <div className={INDEX_PANEL_STACK_CLASS_NAME}>
            <ExampleCard group="stimulant" />
            <ExampleCard group="dissociative" />
          </div>
        </div>
      ),
    },
  ],
  props: [
    { name: "IndexPanelGrid: columns", type: "number", description: "Number of 320px preferred-width columns at >=640px; clamps to >=1." },
    { name: "IndexPanelGrid: gate", type: "IndexPanelColumnGate | null", description: "From useResponsiveColumnCount().gate. Hides provisional grouping until the container is measured, with an eight-second no-JS fallback." },
    { name: "IndexPanelGrid: ref", type: "Ref<HTMLDivElement>", description: "Pass useResponsiveColumnCount().ref to measure this grid's actual content width and gap rather than the viewport." },
    { name: "IndexPanelGrid / Masonry: children", type: "ReactNode", description: "The index cards to lay out." },
    { name: "IndexPanelGrid / Masonry: padded", type: "boolean", default: "true", description: "Page gutters. Pass false when nesting inside an already-padded article body." },
    { name: "INDEX_PANEL_STACK_CLASS_NAME", type: "string", description: "Utility class for a single-column gap-matched stack." },
    { name: "INDEX_PANEL_MASONRY_ITEM_CLASS_NAME", type: "string", description: "Per-item class for masonry children (margin + break-inside-avoid)." },
  ],
  whenToUse: [
    "Laying out the substances / effects / reports index card panels.",
    "Any index-style page that needs masonry or a fixed responsive grid with the shared spacing.",
  ],
  whenNotToUse: [
    "General page content: use the layout/ public content primitives or a plain grid.",
    "Single cards or detail pages.",
  ],
  notes: [
    "Masonry uses CSS columns, so children flow top-to-bottom then wrap; always wrap each child in INDEX_PANEL_MASONRY_ITEM_CLASS_NAME.",
  ],
};
