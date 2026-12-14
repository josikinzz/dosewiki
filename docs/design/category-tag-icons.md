# DoseWiki icons

`Icon` and `IconBadge` use the same local Josie Icons sprite, `public/icons/josie.<digest>.svg`, on DoseWiki, Effect Index and in the editor. Each outline inherits the text color. Give an icon-only control an accessible name since the SVG is decorative. Drawings named in `src/utils/iconNames.ts` or `src/components` are inlined once per page as `#dw-icon-*` symbols; every other drawing loads from the external sprite. The browser only receives the names in `iconData.client.generated.json`, so code that builds a name from data must use a family listed in `generateIconData.ts` or pass `josie:<slug>`.

## Choose an icon

- Use a drawing name such as `josie:site-search` or a [catalog key](../../src/components/common/iconData.generated.json) such as `home:effects`. Existing names like `lucide:search` and `custom:elf` are local aliases. The renderer never constructs a URL from an input name.
- Use `effectIconName` from [the lookup module](../../src/utils/josieIcons.ts) for a published effect slug, English name or path. Resolve scoped aliases to their article link first. Keep individual drawings on effect articles and expanded descriptions. Collapsed effect chips show the name and any expand control.
- Use `getChemicalClassIcon` with an untranslated class key, label or alias. The [chemical index](../../data/substances/chemicalIndexManual.json) maps tree entries to `chemical-class:<key>`. Labels found only on substance articles use their normalized name in the same catalog. Show the drawing on each tree row and in the class heading. In the article’s chemical class chips, show each distinct drawing once and keep every label and link. Secondary tree placements keep their cross-reference arrow. Keep the lineage list text-only.
- For article labels, `publicHref.classification(type, label, { indexCategories, priority })` prefers the chemical tree or an existing substance index tab. Other labels on listed articles open a category of substances linking to the same class. Obscure, hidden and direct-URL-only articles fall back to the general index for these labels, as do references outside articles.
- For category tags, [categoryIcons.ts](../../src/data/config/categoryIcons.ts) resolves symbolic names against the local `class:` keys. The layout editor, article and social card accept the original label, including modifiers such as "Stimulant (mild: short-acting)", or a local catalog key. The editor rejects unknown names and previews the same drawing it saves. Existing unknown assignments use the default layers icon. Alternate class drawings such as `class-alternate:psychedelic-ripple-cap` stay out of the class list and appear only where an editor saves that key.
- Keep ordinary substance and effect index rows as plain bullets. Use icons on the group headings and the effect article itself. The chemical tree uses each class drawing for navigation. Keep the full structure diagrams on substance pages.
- Individual substance drawings (`dose-substance-*`) ship in the sprite as `substance:<slug>` names. Resolve one with `substanceIconName` in `src/utils/josieIcons.ts`, which accepts a slug, route href or display name and returns `undefined` when no drawing exists. Keep binding table rows text-only. Use an action symbol on a mechanism heading only when its name explicitly states that action.
- Warning banners use the local list. A saved icon that no longer resolves displays a warning triangle until an editor chooses a replacement.

## Refresh the snapshot

Edit the standalone SVGs and DoseWiki metadata in the Josie Icons project. From this checkout, run the following with the local path to that project.

```sh
bun run generate:icon-data --from=../josie-icons
bun run generate:home-tile-glyphs
bun run generate:icon-data --check --from=../josie-icons
bun run generate:home-tile-glyphs --check
```

Include the sprite, [MIT notice](../../public/icons/LICENSE.txt), generated catalog and updated homepage metrics together. Development and production builds check the local files and static icon names. They work without the Josie Icons checkout. The offline reader and social card generators embed artwork from this same snapshot.

Check the homepage, substance and effect articles, and the two index views at small and large sizes. In the editor, check the category and warning previews in both themes.
