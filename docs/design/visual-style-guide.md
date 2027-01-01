# Visual style guide

This page lists the visual tokens dose.wiki uses and where each one lives. The [UI kit](ui-kit.md) covers the components that consume them, and `/dev/kit` renders both.

## Color

`src/styles/site-colors.css` holds every shared color. Each `--theme-*` variable has a dark value on `:root` and a light value on `html[data-theme="light"]`, side by side. `src/styles/*-tokens.generated.css` holds the compiled surface and accent layers, and `bun run generate:appearance-css` rebuilds them after a palette source changes. `src/theme/theme-token-interface.json` lists the `dose-*` Tailwind aliases.

Surface and Accent are independent appearance axes, and both work in Vivid, Clinical, and Wiki. Surface owns the canvas, panels, fields, borders, and material depth. Unsaved, every combination rests on neutral surfaces, and Clinical uses restrained material tints. Accent owns brand and interactive emphasis. Each visual style and color scheme pair has its own resting accent in `DEFAULT_APPEARANCE_COLORS` (`src/theme/appearanceChroma.ts`): Vivid rests on orchid in both schemes, Clinical rests on teal, and Wiki rests on its link blue. Accented elements read `--theme-accent*`, so they follow whichever accent is live. Success, information, caution, unsafe, danger, evidence, and interaction colors do not follow the Accent control.

Wiki keeps its own palette in `src/styles/wiki-theme.css`. The `--w-seed-*` values are the authored colors, and the Surface and Accent controls derive the live `--w-*` values from them: Accent rotates and scales the link and fill family, and Surface mixes the paper, cell, and rule family toward the chosen hue. `src/theme/wikiPalette.ts` names the seeds each control owns, and `bun run generate:appearance-css` fails when the stylesheet lacks one.

Themes change how the site looks, never how it is laid out. What gets a box and what goes inside it, order, alignment, widths, spacing and the arrangement of chips, tabs, lists and tables are the same in Vivid, Clinical and Wiki. Themes may differ in color, typeface, corners, borders and fills, and link style. Write layout rules once in the shared sheets, not under `data-visual-style`.

The Wiki sheet loads outside the cascade layers, so a plain rule already beats component utilities. Use `!important` only to beat another forced rule. Style a component through its `.theme-*` class or state attribute, such as `.theme-button-boxed` or `data-selected`, and never by matching part of a utility class name.

| Role | Tokens | Typical use |
| --- | --- | --- |
| Page canvas | `--theme-body-bg`, `--theme-page-start`, `--theme-page-mid`, `--theme-page-end` | Base color and the light Vivid page gradient |
| Chrome rails | `--theme-frosted-control-on-panel-*`, `--theme-chrome-*` | Header, footer, mobile navigation |
| Selected controls | `--theme-selected-control-*` | Active routes, tabs, exclusive choices |
| Inline references | `--theme-inline-reference-*` | Citation markers and linked reference numbers |
| Passive information | `--theme-article-neutral-panel-*` | Reagent rows, table of contents, duration rows, data chips |
| Panels | `--theme-frosted-panel-bg`, `--theme-nested-panel-bg`, `--theme-frosted-panel-border` | Reading cards and nested groups |
| Compact controls | `--theme-frosted-control-*`, `--theme-frosted-control-on-panel-*` | Pills, chips, badges, nested controls |
| Accent and text | `--theme-accent-*`, `--theme-text-*`, matching `text-dose-*` aliases | Brand hierarchy, links, icons, emphasis |
| Evidence and risk | `--theme-evidence-*`, `--theme-success-*`, `--theme-semantic-*`, `--theme-danger-*`, `--theme-warning-*` | Evidence, success, interaction severity, warnings |
| Fields | `--theme-field-*` | Inputs, search, editor controls |
| Borders and focus | `--theme-border-*`, `--theme-card-border*`, `--theme-ring-*` | Outlines, separators, focus |

Raw `black/*` utilities appear only in media scrims over imagery. The dose and plateau tier tints live in `src/styles/utilities-theme.css` and read per-scheme tokens from `src/styles/site-colors.css`.

## Type

- `--font-family-body` is the readable sans stack for body copy, subsection titles, and dense data.
- `--font-family-display` and the `font-display` utility carry the site face for the wordmark, hero moments, and top-level headings. `src/app/_fonts/dosewiki.ts` is the dose.wiki face. [Font swap](font-swap-howto.md) explains how to change it.
- Uppercase microcopy has two recipes in `src/styles/utilities-typography.css`, both tracked at `--type-tracking-label` (0.16em): `type-meta-label` (12px) for standalone labels and group headings, and `type-chip-label` (11px) for text inside chips, pills, and badges.
- Dense labels use `text-2xs` (11px), captions `text-xs`, interface text `text-sm`, body `text-base` and long reading text `text-lead` (17px). These follow the reader's Text size setting. A literal size such as `text-[13px]` does not scale. The 16px field text that stops iOS zooming is the one literal size.

## Facts and names

These rules change what a reader sees, never the stored text.

- Doses, routes and numeric ranges go through `src/utils/factFormat.ts`: "40 mg", "150 µg", "10–30 mg". `statedValue` hides placeholders such as "Not specified".
- A trip date shows only the precision its author gave: "24 June 2021", "March 2018". Change-log dates and times go through `src/components/changelog/changeDates.ts` and are UTC.
- Names keep their own capitals. Never apply `uppercase` or `capitalize` to a substance, person or file name. `unbrokenName` stops a line from breaking inside "5-MeO-MiPT".
- In right-to-left languages, wrap Latin names and measured facts with the helpers in `src/components/i18n/bidi.tsx`.
- Lists are A to Z in the reader's language, ignoring case, with numbers in numeric order.

## Page details

- An index page has one large centred title through `PageHeader`. A page about one thing uses `type-item-title` (40px).
- On a left-aligned page, text, cards and captions share the left edge. On phones, cards fill the page width.
- A label sits on the same baseline as its value.
- An icon earns its place by telling items apart. Drop one that only repeats the label beside it.
- Search marks are a flat tint with no padding, shadow or radius, so letters do not move.
- A contents link calls `jumpToSection`, which re-measures until the heading rests below the header.

## Geometry

Corners are role tokens in `src/styles/base.css`, and `src/styles/pro-theme.css` sets the Clinical values. Wiki squares every corner in `src/styles/wiki-theme.css`, except 2px fields and round indicators.

| Role | Used by | Vivid | Clinical | Wiki |
| --- | --- | --- | --- | --- |
| `rounded-chip` | Name chips, small tags | 4px | 3px | 0px |
| `rounded-control` | Buttons, fields, tabs, menu items | 5px | 4px | 0px, 2px for fields |
| `rounded-card` | Cards, dialogs, popovers | 6px | 4px | 0px |
| `rounded-panel` | State and hero panels | 12px | 6px | 0px |
| `rounded-pill` | Capsules | 9999px | 9999px | 0px |

Use these five roles instead of `rounded-md`, `rounded-xl` and the other generic steps. Lint rejects generic corners, literal text sizes and numeric durations in components.

The roles nest in order, chip, control, card, panel, so an inner corner is never rounder than its container.

Controls that sit side by side share one height ladder:

| Height | Controls |
| --- | --- |
| 20px | Small pill |
| 24px | Badge, metadata pill |
| 28px | Chip, name chip (`Button` `chip` and `xs`) |
| 32px | Compact button, pill, quiet, toggle `sm`, tab trigger |
| 36px | Menu row (`.theme-menu-row`) |
| 40px | `Button` default and `icon`, `Input` and `Select` `sm` |
| 44px | `Button` `lg`, default field, coarse-pointer floor |
| 48px | Large field |

Chips and pills pin their height with `h-*`, so a ring or border does not change it.

## Light and material

Give each surface one visible edge. A second inset highlight makes the top heavier than the sides. A transparent border between a ring and a highlight splits that edge in two.

| Surface | Treatment |
| --- | --- |
| Reading card | Solid fill, one thin border and no resting shadow. The shared `--theme-frosted-*` names still supply these matte colors. |
| Nested group | A small change in fill and a quieter border. A top-level index card keeps the main card treatment. |
| Count or status | A compact tint. Keep the label and the semantic color visible. |
| Button or navigation tile | Vivid tiles use a soft upper-left light across a single border. Clinical tiles use a solid border. Wiki uses a flat fill and a single accent border for selection. In dark Vivid, primary actions use a softer solid fill at rest and the full accent on hover. |
| Input | Vivid and Clinical use a shallow inset shadow. Wiki keeps fields flat. Invalid fields get one stronger error border. |
| Floating layer | Popovers, menus, selects, dialogs and command palettes use `--theme-elevation-overlay`. Dialogs also dim the page with `.theme-scrim`. |

Keep keyboard focus visible independently of the resting edge. Check the same component at rest, on hover, when selected and during keyboard navigation across Vivid, Clinical and Wiki in both color schemes.

`src/styles/base.css` sets `accent-color`, the caret, `::selection`, `::placeholder` (faint tier at full opacity), and scrollbars from the palette.

## Motion

`src/styles/base.css` defines three durations and two curves.

| Token | Value | Used for |
| --- | --- | --- |
| `--motion-fast` | 180ms | Color, border, and opacity. A bare `transition` utility uses it. |
| `--motion-base` | 240ms | Transform, shadow, and surface lifts |
| `--motion-slow` | 420ms | Section entrances |
| `--ease-out` | `cubic-bezier(0.25, 1, 0.5, 1)` | Every transition |
| `--ease-loop` | `cubic-bezier(0.45, 0, 0.55, 1)` | Infinite loops |

Components use `duration-fast`, `duration-base` and `duration-slow` for these values.

The entrance utilities live in `src/styles/utilities-theme.css`, and each one respects `prefers-reduced-motion`.

| Utility | Behavior |
| --- | --- |
| `theme-section-card-enter` | `SectionCard` entrance over `--motion-slow` with a tokenized delay |
| `theme-tab-panel-enter` | Index panel and route-of-administration content, a 240ms fade with a 4px upward settle |
| `theme-reveal-enter` | A 180ms, 2px content entrance |
| `theme-overlay-enter` | A 180ms, 4px anchored panel entrance |
| `theme-feedback-enter` | A fade over `--motion-fast` |
| `theme-navigation-target` | A brief neutral background emphasis on citation and report-phase anchor targets |

Menu highlights are instant so they keep pace with arrow keys. `Button` settles 1px on press, and reduced motion keeps it still. At 768px and above, public route pills draw a canvas-colored circle behind the selected icon that scales from 0.55 to 1 over `--motion-base` while the glyph stays fixed.

## Icons

`Icon` from `src/components/common/Icon.tsx` renders the self-hosted Josie Icons sprite. Use 14px beside small text, 16px in controls and body text, and 20px in headings and the site header. Larger sizes are for page titles and empty states. Use `josie:site-search` or a local alias such as `lucide:search`. `src/data/config/categoryIcons.ts` resolves category keys, and [category tag icons](category-tag-icons.md) explains how to change one.
