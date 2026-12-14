import {
  IndexCard,
  IndexCardList,
  IndexCardListItem,
  IndexCardSection,
} from "@/components/common/IndexCard";
import { publicHref } from "@/utils/publicHref";

import type { StoryDef } from "../registry/types";

function SubstanceList({ items }: { items: string[] }) {
  return (
    <IndexCardList>
      {items.map((label) => (
        <IndexCardListItem key={label} label={label} href={publicHref.search(label)} />
      ))}
    </IndexCardList>
  );
}

const STIMULANTS = ["Amphetamine", "Caffeine", "Cocaine", "Methylphenidate"];

export const indexCardStory: StoryDef = {
  id: "index-card",
  name: "IndexCard",
  tier: "common",
  status: "stable",
  summary:
    "Collapsible panel used by the Substance and Effect index pages: glass surface, icon + counted title, and an expand/collapse region for its list of items.",
  source: "src/components/common/IndexCard.tsx",
  importLine: 'import { IndexCard } from "@/components/common/IndexCard";',
  exports: ["IndexCard"],
  examples: [
    {
      label: "Substance class",
      note: "The title, count, dots and chevron form one control. Classes with three or fewer entries stay open.",
      background: "plain",
      render: () => (
        <IndexCard substance title="Stimulants" icon="lucide:zap" count={STIMULANTS.length}>
          <SubstanceList items={STIMULANTS} />
        </IndexCard>
      ),
    },
    {
      label: "Collapsed",
      note: "Set defaultExpanded to false to start closed. Use the ellipsis and chevron to open the list.",
      background: "plain",
      render: () => (
        <IndexCard
          title="Psychedelics"
          icon="lucide:eye"
          count={3}
          defaultExpanded={false}
        >
          <SubstanceList items={["LSD", "Psilocybin", "Mescaline"]} />
        </IndexCard>
      ),
    },
    {
      label: "Dim tone",
      note: 'tone="dim" uses the quieter article panel surface.',
      background: "plain",
      render: () => (
        <IndexCard
          title="Depressants"
          icon="lucide:moon"
          count={2}
          tone="dim"
        >
          <SubstanceList items={["Alcohol", "GHB"]} />
        </IndexCard>
      ),
    },
    {
      label: "With description",
      note: "Optional sub-label sits under the title.",
      background: "plain",
      render: () => (
        <IndexCard
          title="Dissociatives"
          icon="lucide:waves"
          count={2}
          description="NMDA antagonists and related agents"
        >
          <SubstanceList items={["Ketamine", "Nitrous oxide"]} />
        </IndexCard>
      ),
    },
    {
      label: "Icon hidden",
      note: "hideIcon removes the class symbol. The title, count and disclosure mark remain.",
      background: "plain",
      render: () => (
        <IndexCard
          title="Opioids"
          icon="lucide:pill"
          count={3}
          hideIcon
        >
          <SubstanceList items={["Codeine", "Morphine", "Tramadol"]} />
        </IndexCard>
      ),
    },
    {
      label: "Linked title",
      note: "titleHref makes the title a navigation link (renders a next/link).",
      background: "plain",
      render: () => (
        <IndexCard
          title="Cannabinoids"
          icon="lucide:leaf"
          count={2}
          titleHref={publicHref.category("cannabinoids")}
        >
          <SubstanceList items={["THC", "CBD"]} />
        </IndexCard>
      ),
    },
    {
      label: "Sectioned rows, qualifiers, and sub-items",
      note: "Section labels group rows. A qualifier sits at the end of its row and a hollow bullet marks a nested item.",
      background: "plain",
      render: () => (
        <IndexCard title="Subjective effects" icon="fluent:thinking-24-regular" count={4}>
          <IndexCardSection title="Cognitive" count={2} titleHref="/effects">
            <IndexCardList>
              <IndexCardListItem
                label="Analysis suppression"
                icon="effect:analysis-suppression"
                href="/effects/analysis-suppression"
                meta="(common)"
              />
              <IndexCardListItem label="Wakefulness" icon="effect:wakefulness" href="/effects/wakefulness" />
            </IndexCardList>
          </IndexCardSection>
          <IndexCardSection title="Physical" count={2} showDivider>
            <IndexCardList>
              <IndexCardListItem label="Nausea" href="/effects/nausea" />
              <IndexCardListItem
                label="Vomiting"
                href="/effects/nausea"
                meta="(common)"
                depth={1}
              />
            </IndexCardList>
          </IndexCardSection>
        </IndexCard>
      ),
    },
    {
      label: "Singular count",
      note: "This class has one substance, so it stays open without a disclosure mark.",
      background: "plain",
      render: () => (
        <IndexCard substance title="Empathogens" icon="lucide:heart" count={1}>
          <SubstanceList items={["MDMA"]} />
        </IndexCard>
      ),
    },
  ],
  props: [
    { name: "title", type: "string", description: "Card heading; also feeds default toggle and action aria-labels." },
    { name: "icon", type: "IconName", description: "Leading glyph (local icon key, e.g. \"lucide:zap\"). Doubles as the optional copy-list control." },
    { name: "count", type: "number", description: "Item count shown in the badge beside the title." },
    { name: "substance", type: "boolean", default: "false", description: "Makes the heading the toggle for substance lists longer than three entries." },
    { name: "children", type: "ReactNode", description: "Collapsible body content, typically an item list." },
    { name: "defaultExpanded", type: "boolean", default: "true", description: "Initial open state in uncontrolled mode." },
    { name: "expanded", type: "boolean", description: "Controlled open state; pair with onExpandedChange." },
    { name: "onExpandedChange", type: "(expanded: boolean) => void", description: "Fired when the toggle changes." },
    { name: "contentId", type: "string", description: "Stable id for the collapsible region (aria-controls); auto-generated otherwise." },
    { name: "description", type: "ReactNode", description: "Optional faint sub-label under the title." },
    { name: "titleHref", type: "string", description: "Makes the title a next/link to this href." },
    { name: "onTitleClick", type: "() => void", description: "Makes the title a button (used when no titleHref)." },
    { name: "onIconClick", type: "() => void", description: "Makes the icon an action button (e.g. copy list)." },
    { name: "iconActionLabel", type: "string", description: "Accessible label for the icon action button." },
    { name: "iconActiveState", type: "boolean", default: "false", description: "Swaps the icon for a green check (e.g. \"copied\" feedback)." },
    { name: "toggleLabel", type: "string", description: "Override for the expand/collapse button aria-label." },
    { name: "tone", type: '"default" | "dim"', default: '"default"', description: '"dim" uses the quieter article panel surface.' },
    { name: "hideIcon", type: "boolean", default: "false", description: "Drops the leading icon; count rides inline with the title." },
    { name: "IndexCardSection.id", type: "string", description: "Anchor id when the section is a link or contents destination." },
    { name: "IndexCardListItem.meta", type: "ReactNode", description: "Quiet trailing qualifier on a row, e.g. \"(common)\"." },
    { name: "IndexCardListItem.depth", type: "0 | 1", default: "0", description: "1 indents the row with a hollow bullet, marking it as a sub-item of the row above." },
  ],
  whenToUse: [
    "Collapsible category panels on the Substance and Effect index pages.",
    "Any counted, expandable list grouping that should match index-page chrome.",
  ],
  whenNotToUse: [
    "Non-collapsible content cards: reach for ContentCard / Surface recipes instead.",
    "Prose sections in an article body: this is index chrome, not prose layout. The exception is index content that happens to sit inside an article: the Effect Index intensity-scale articles embed effect roundups, and those are the same panel.",
  ],
  notes: [
    "Substance headings toggle the list. The class symbol opens separate actions when available. In other index cards, the title and toggle are separate.",
    "Works controlled (expanded + onExpandedChange) or uncontrolled (defaultExpanded).",
    "Pairs with the sibling IndexCardSection / IndexCardList / IndexCardListItem helpers from the same module for body content.",
  ],
};
