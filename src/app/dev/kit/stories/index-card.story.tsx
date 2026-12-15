import {
  IndexCard,
  IndexCardList,
  IndexCardListItem,
  IndexCardSection,
} from "@/components/common/IndexCard";
import { slugify } from "@/utils/slug";
import { publicHref } from "@/utils/publicHref";

import type { StoryDef } from "../registry/types";

function SubstanceList({ items }: { items: string[] }) {
  return (
    <IndexCardList>
      {items.map((label) => (
        <IndexCardListItem key={label} label={label} href={publicHref.substance(slugify(label))} />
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
    "Substance and effect indexes group links in a matte card with an icon, a count and an expandable list.",
  source: "src/components/common/IndexCard.tsx",
  importLine: 'import { IndexCard } from "@/components/common/IndexCard";',
  exports: ["IndexCard"],
  examples: [
    {
      label: "Substance class",
      note: "Open the class from its name. The icon offers copy and navigation. The count and chevron fold the list.",
      background: "plain",
      render: () => (
        <IndexCard
          title="Stimulants"
          titleHref={publicHref.category("stimulant")}
          icon="class:stimulant"
          count={STIMULANTS.length}
          copySections={[{ items: STIMULANTS }]}
        >
          <SubstanceList items={STIMULANTS} />
        </IndexCard>
      ),
    },
    {
      label: "Collapsed",
      note: "Set defaultExpanded to false to start closed. Use the count or chevron to open the list.",
      background: "plain",
      render: () => (
        <IndexCard
          title="Psychedelics"
          titleHref={publicHref.category("psychedelic")}
          icon="class:psychedelic"
          count={4}
          defaultExpanded={false}
        >
          <SubstanceList items={["LSD", "Psilocybin Mushrooms", "Mescaline", "DMT"]} />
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
          titleHref={publicHref.classification("psychoactive", "depressant")}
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
          titleHref={publicHref.category("dissociative")}
          icon="lucide:waves"
          count={2}
          description="NMDA antagonists and related agents"
        >
          <SubstanceList items={["Ketamine", "Nitrous"]} />
        </IndexCard>
      ),
    },
    {
      label: "Icon hidden",
      note: "hideIcon removes the class symbol. The title and count remain.",
      background: "plain",
      render: () => (
        <IndexCard
          title="Opioids"
          titleHref={publicHref.category("opioid")}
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
          titleHref={publicHref.category("cannabinoid")}
        >
          <SubstanceList items={["Cannabis", "AB-FUBINACA"]} />
        </IndexCard>
      ),
    },
    {
      label: "Sectioned rows, qualifiers, and sub-items",
      note: "Section labels group rows. A qualifier sits at the end of its row and a hollow bullet marks a nested item.",
      background: "plain",
      render: () => (
        <IndexCard title="Subjective effects" titleHref={publicHref.effects()} icon="fluent:thinking-24-regular" count={4}>
          <IndexCardSection title="Cognitive" count={2} titleHref={publicHref.effectCategory("cognitive-effects")}>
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
          <IndexCardSection title="Physical" count={2} titleHref={publicHref.effectCategory("physical-effects")}>
            <IndexCardList>
              <IndexCardListItem label="Nausea" href="/effects/nausea" />
              <IndexCardListItem
                label="Nausea suppression"
                href="/effects/nausea-suppression"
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
        <IndexCard titleHref={publicHref.category("entactogen")} title="Empathogens" icon="lucide:heart" count={1}>
          <SubstanceList items={["MDMA"]} />
        </IndexCard>
      ),
    },
  ],
  props: [
    { name: "title", type: "string", description: "Card heading; also feeds default toggle and action aria-labels." },
    { name: "icon", type: "IconName", description: "Leading glyph (local icon key, e.g. \"lucide:zap\"). Doubles as the optional copy-list control." },
    { name: "count", type: "number", description: "Item count shown in the badge beside the title." },
    { name: "visibleRowCount", type: "number", description: "Number of rows currently shown in a partial list. Controls the return to the heading." },
    { name: "countLabel", type: "string", description: "Localized description of the count for assistive technology." },
    { name: "children", type: "ReactNode", description: "Collapsible body content, typically an item list." },
    { name: "defaultExpanded", type: "boolean", default: "true", description: "Initial open state in uncontrolled mode." },
    { name: "expanded", type: "boolean", description: "Controlled open state; pair with onExpandedChange." },
    { name: "onExpandedChange", type: "(expanded: boolean) => void", description: "Fired when the toggle changes." },
    { name: "contentId", type: "string", description: "Stable id for the collapsible region (aria-controls); auto-generated otherwise." },
    { name: "description", type: "ReactNode", description: "Optional faint sub-label under the title." },
    { name: "titleHref", type: "string", description: "Makes the title a next/link to this href." },
    { name: "openTitleInNewTab", type: "boolean", default: "false", description: "Keep an editor draft open when following a published heading. Also available on IndexCardSection." },
    { name: "onTitleClick", type: "() => void", description: "Makes the title a button (used when no titleHref)." },
    { name: "copySections", type: "IndexCopySection[]", description: "List titles and names to copy as Markdown from the icon menu." },
    { name: "titleLinkLabel", type: "string", description: "Destination label in the optional icon menu." },
    { name: "toggleLabel", type: "string", description: "Override for the expand/collapse button aria-label." },
    { name: "tone", type: '"default" | "dim"', default: '"default"', description: '"dim" uses the quieter article panel surface.' },
    { name: "hideIcon", type: "boolean", default: "false", description: "Drops the leading icon; count rides inline with the title." },
    { name: "IndexCardSection.id", type: "string", description: "Anchor id when the section is a link or contents destination." },
    { name: "IndexCardListItem.meta", type: "ReactNode", description: "Quiet trailing qualifier on a row, e.g. \"(common)\"." },
    { name: "IndexCardListItem.details", type: "ReactNode", description: "Second line outside the row link, suitable for linked metadata." },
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
    "Names link to their destinations. The count and chevron fold lists of four or more. Long lists offer a return to the heading.",
    "Works controlled (expanded + onExpandedChange) or uncontrolled (defaultExpanded).",
    "Pairs with the sibling IndexCardSection / IndexCardList / IndexCardListItem helpers from the same module for body content.",
  ],
};
