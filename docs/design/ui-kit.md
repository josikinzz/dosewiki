# UI kit

The UI kit is the set of shared components in `src/components/` and the editor kit in `src/features/dev/components/`. `/dev/kit` renders every shared export with its real variants, an import line, and usage notes. When this page and a rendered component disagree, the component source is right. Color, type, corner, height, and motion values live in the [visual style guide](visual-style-guide.md).

## Browse the catalog

Run `bun run dev` and open `/dev/kit`. The route is auth-gated like the rest of `/dev`. `/about/icons` is the public icon library; it shows every dose.wiki and interface drawing in the Josie Icons sprite with its keys and a zip download.

The appearance cog has four independent controls: color scheme, visual style, surfaces, and accent. The catalog covers color scheme and visual style. Readers see the styles as **Vivid**, **Clinical**, and **Wiki**. Code and stylesheets call them `fun`, `pro`, and `wiki`, carried as `data-visual-style`. The color scheme axis is `ColorScheme` in code and `data-theme` in the DOM.

## Tiers

Each tier has its own barrel.

| Tier | Path | Contents |
| --- | --- | --- |
| Primitives | `src/components/ui/` | Radix and shadcn building blocks: `Button`, `Badge`, `Surface` (with `ContentCard`, `InteractiveContentCard`, `NestedContentCard`, `StatusState`, `DangerCallout`), `Dialog`, `Select`, `Tabs`, `Input`, `Popover`, and more |
| Common | `src/components/common/` | Recipes on top of primitives: `Icon`, `IconBadge`, `SectionCard`, `StateCard`, `ExpandButton`, `DisclosureCard`, `ArticleSection`, public tokens |
| Layout | `src/components/layout/` | Public page shells and chrome: `Header`, `Footer`, `PageHeader`, public content and page primitives, segmented tabs |
| Editor kit | `src/features/dev/components/` | Dev tool components: `Notice`, `EditorSection`, `EditorField`, `EditorList`, `ConfirmDialog`, `SaveLine`, the unsaved-work registry, and shortcut hooks. Editor build only. |

```ts
import { Button, Badge, Surface, ContentCard } from "@/components/ui";
```

`Surface` is the shared card and panel shell. `SectionCard` composes `InteractiveContentCard` for public section content.

Use [index panels](index-panels.md) for counted lists in columns. The heading opens its destination, the count and chevron fold the list, and the icon offers list actions.

Use `NestedContentCard` for a group inside a reading card. Each surface owns its [edge and depth](visual-style-guide.md#light-and-material). Keep keyboard focus separate and let the shared component supply the resting border.

The editor kit provides `ConfirmDialog` and a shared unsaved-work guard. ESLint catches local `beforeunload` handlers and native `confirm()` calls in editors.

## Buttons and selection

`Button` takes tone from `variant`, corners from `shape` and the chosen state from `selected`. Use `variant="secondary" shape="pill"` for filters, back links and toolbar triggers, and `variant="ghost" size="icon"` for icon-only actions. Add a feature-specific look in the owning component, not as a variant.

Buttons, toggles and tabs share one selected look from the `--theme-selected-control-*` tokens: a tinted fill in Vivid, an accent outline in Clinical, and a pale fill with a link-blue border in Wiki. Set `aria-pressed` or `aria-current` with `selected`. The States block in the Button story shows every variant at rest, selected and disabled.

## Editor status and requests

Every dev tool reports loading, success, warning, and error through `Notice` (`tone`, `placement="page" | "inline"`, `dismiss`). Only `danger` is announced as an alert. Loading and every other tone are a polite status. With `dismiss`, an error stays until the editor dismisses it, and a success clears itself. Dev tool requests go through `devFetch()` in `src/features/dev/tools/devFetch.ts`, and each caller validates the fields it reads.

## Touch targets

Under a coarse pointer, compact controls reach 44px.

- The `Button` sizes `sm`, `pill`, `xs`, `chip`, and `quiet` carry `[@media(pointer:coarse)]:min-h-11`.
- `src/components/ui/touchTargets.ts` exports the other recipes. `TOUCH_ICON` sizes a standalone icon-only control, and `TOUCH_PILL` sets a height-only floor.
- `TOUCH_HALO` grows a centered `::before` hit area to 44px while the rendered box keeps its desktop geometry. `ExpandButton`, `ExpandIndicator` hosts, and controls nested in a chip or a prose row use it.
- `TOUCH_HALO_Y` grows only the height. Controls that sit side by side, such as citation backlink numerals, use it, and the row supplies coarse-pointer spacing so neighboring halos do not overlap.

The `sm` size of `Input`, `Textarea`, `EditorSelect`, and the Select trigger renders `text-[16px] md:text-sm`, so iOS does not zoom on focus.

## Disclosure

Use three horizontal dots and a chevron together wherever readers reveal or fold content in place. The dots tell readers there is more to see, which is especially helpful when intoxication makes a lone chevron easy to miss. Keep the dots still. Point the chevron down to reveal more and up to collapse.

Use `ExpandButton` for a standalone control. Inside an existing button, pass its expanded state to `ExpandIndicator`. Inside a native `summary`, omit `isExpanded` so the browser's `details[open]` state controls the icon even before hydration.

Both controls use `DisclosureGlyph`. Its two strokes move through a horizontal line as the section opens or closes. A second tap reverses the motion from the current position. Reduced motion switches directly between the two states.

Keep the full mark beside a signed count and in collapsible index headings. Omit it on lists that stay open. Selects, dropdown menus, mobile menus and navigation keep their own chevrons.

Use `ProseDisclosure` directly after a sentence when the paragraph continues or has supporting detail. It keeps the animated mark attached to the last word, with a quiet accent and a 44px touch target. Give it a specific accessible name and the ID of the text it controls. Keep findings visible and put headings such as “Mechanism” inside the expanded detail.

In Subjective Effects, show introductions in full in a single column. In multiple columns, fold text longer than six lines after the first complete sentence. Keep a single sentence intact. Article disclosures show keyboard focus with an accent underline on the glyph. Forced colors retain the system outline.

Legality lists countries under their exact status, so rows do not repeat it. A status with more than 12 countries shows the first 10 and a count button. Map links, saved addresses and find-in-page open the rest. The expanded map fills the screen and turns sideways on an upright phone. A mouse names the country under it; a click or tap names it in the bottom bar, with a link to its entry.

| `ExpandButton` variant | Use |
| --- | --- |
| `inline` | Icon only, with no container. Inside chips, badges, inline prose, and compact value rows. For a row whose only action reveals a note, use a single button containing the label and the mark. |
| `chip` | The whole chip is the control, with its label and the indicator in one capsule |
| `count` | A signed count before the mark for aliases, reports, references and reagent rows |
| `floating` | A standalone section reveal that needs its own weight |
| `card` | A contained reveal inside a larger card |
| `faint` | Secondary details in a dense list |

## Substance articles

Keep one control at the boundary of each excerpt or list. Render the additional material immediately after it, so the next Tab reaches the first new link. Keep the label, signed count and disclosure mark together on both open and close. Give each interactive row its own touch target. Reserve the mark for content that exists.

Use small bracketed superscripts for inline citations. They scale with the surrounding text, with extra invisible touch padding. The full-size numbers belong in References. A return link restores focus to its exact marker and opens only the containing panels.

The reading flow owns spacing between sections. The wide facts panel floats when Introduction and Dosage lead the article at 1200px and up. Changing width or section order must preserve the route, table, open details and focus. Keep the substance warning ahead of facts in every reading order.

Use the width available beside or below the facts panel. Introductions, excerpts and interaction explanations fill their column. Pair related summaries when both fit at the reader’s text size. A long Pharmacology table opens across the pair. Tolerance and Toxicity entries grow independently. Center section-wide reveals such as Full history and the Trip Reports count. Keep a local reveal next to the material it explains. Log opens a journal menu and uses a single chevron.

## Name chips and pills

`PublicNameChip` renders names of public entities and concepts, including effects, interaction substances, classifications and contributors. In substance articles, use `ArticleDetailChip` for names with optional explanations. A link alone needs no disclosure mark. When both actions exist, the underlined name opens the destination and the adjacent `ExpandButton` reveals the explanation inside the same chip. Without a destination, the name belongs to the button. Show the name once, with the effect icon when open and available.

Source-attribution pills such as TripSit and PROtestkit use `theme-external-source-pill`, which shares the name-chip surface tokens. Let a credit wrap before the byline when needed. `Badge` carries status and severity, `PublicChipNav` carries navigation and filter chips, and `PublicPill` carries metadata.

## Index panels

`IndexPanelGrid` and `IndexPanelMasonry` lay out substance, effect, category, and article panels. Both prefer 320px columns, shrink only when the container is narrower, and use 20px gaps below `lg` and 24px at `lg`. Responsive grouped grids pass the `ref`, `count`, and `gate` from `useResponsiveColumnCount`, so column counts follow the content box instead of the viewport. `resolveEffectCategoryIcon` in `src/features/effects/pages/effectsIndexConfig.ts` resolves effect category titles, slugs, and labels to icons.

## Menus and focus

`DropdownMenu`, `Select`, and `Command` rows use `.theme-menu-row`, and group headings use `.theme-menu-label`. `focusRingClassName` and `theme-focus-ring` draw a 2px neutral keyboard-focus outline in Vivid and Clinical. Wiki uses a 2px accent outline. Fields emphasize their existing border, with a flush outline in Wiki.

Mark the chosen menu row with the accent color and a check at its end, without indenting the other rows. A focused field takes a muted accent border from `--theme-field-focus-border`. Index links change to the accent color on hover and draw no box. A dropdown menu with rows below its edge fades the last one and shows a down arrow, because phones hide scrollbars.

The sticky header underlines the label of the `aria-current="page"` link once across all three styles. Keep the link and its submenu button free of bottom borders. The Wiki mobile menu marks the current row with a leading rule.

## Accent utilities

Accent color resolves through theme tokens, so the appearance cog's hue slider repaints every accented pixel.

| Element | Utility |
| --- | --- |
| Section headings | `.theme-accent-heading` or `text-[var(--theme-section-heading)]` |
| Accented `<strong>` | `.theme-accent-emphasis`, or `.theme-accent-emphasis-scope` on a container |
| Accent icons | `.theme-icon-accent`, or `text-dose-accent-strong` where a Tailwind variant such as `hover:` is needed |
| Link underlines | `.theme-accent-underline` |
| Rings, gradients, color mixes | `--theme-*` tokens, the `dose-*` Tailwind aliases, or `rgb(var(--c-*))` channel seeds |

## Dividers

- `theme-horizontal-divider` separates article content, expanded detail blocks, menu groups, and rich text. It draws `--theme-horizontal-divider-image`. `theme-gradient-divider` is an older name for the same image.
- `theme-section-group-divider` marks major article group transitions, such as subjective-effect families. It owns its top spacing and hides itself on the first group.
- `theme-horizontal-divider-block` draws matching top and bottom rules.
- Plain token borders and `divide-y` separate table rows, dense lists, and card internals.

## CSS placement

A `.theme-*` class that one feature uses lives in that feature's sheet inside `@layer utilities`, for example `src/features/dev/dev-tools.css` or `src/app/china/china.css`. A class that two features or the shared tiers use lives in `src/styles/utilities-theme.css`. Values that differ between dark and light are `--theme-*` tokens with a value per scheme in `src/styles/site-colors.css`.

## Add a story

Each runtime export from `ui/`, `common/`, `layout/`, and `src/features/dev/components/index.ts` has a catalog story.

1. Export the component from its tier's barrel.
2. Add or update a story in `src/app/dev/kit/stories/`. Use the `StoryDef` contract in `src/app/dev/kit/registry/types.ts`, list every runtime symbol in `exports`, and show each one in an example.
3. Register the story in `src/app/dev/kit/registry/index.ts`.
4. Open `/dev/kit` and confirm that the story renders.
