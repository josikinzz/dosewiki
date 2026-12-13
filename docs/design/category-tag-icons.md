# DoseWiki icons

`Icon` and `IconBadge` use the same local [Josie Icons sprite](../../public/icons/josie.svg) on DoseWiki, Effect Index and in the editor. Each outline inherits the text color. Give an icon-only control an accessible name since the SVG is decorative.

## Choose an icon

- Use a drawing name such as `josie:site-search` or a [catalog key](../../src/components/common/iconData.generated.json) such as `home:effects`. Existing names like `lucide:search` and `custom:elf` are local aliases. The renderer never constructs a URL from an input name.
- Use `effectIconName` from [the lookup module](../../src/utils/josieIcons.ts) for a published effect slug, English name or path. Resolve scoped aliases to their article link first. Keep individual drawings on effect articles and expanded descriptions. Collapsed effect chips show the name and any expand control.
- Use `getChemicalClassIcon` with an untranslated class key, label or alias. The [chemical index](../../data/substances/chemicalIndexManual.json) maps tree entries to `chemical-class:<key>`. Labels found only on substance articles use their normalized name in the same catalog. Show the drawing on each tree row and in the class heading. In the article’s chemical class chips, show each distinct drawing once and keep every label and link. Secondary tree placements keep their cross-reference arrow. Keep the lineage list text-only.
- For published article labels, `publicHref.classification(type, label, "article")` uses the chemical tree or the existing substance index tab when available. Other labels open a category listing public substances with that exact normalized classification. References to unknown classes outside articles still open the general index.
- For category tags, [categoryIcons.ts](../../src/data/config/categoryIcons.ts) resolves symbolic names against the local `class:` keys. Use the original label for lookup so a modifier such as "(mild)" stays visible without changing the drawing. The layout editor accepts these names and catalog keys. Unknown assignments use the default layers icon.
- Keep ordinary substance and effect index rows as plain bullets. Use icons on the group headings and the effect article itself. The chemical tree uses each class drawing for navigation. Keep the full structure diagrams on substance pages.
- Individual substance silhouettes stay in the Josie Icons library. The site generator excludes `dose-substance-*` from the sprite, lookup and editor options. Keep binding table rows text-only. Use an action symbol on a mechanism heading only when its name explicitly states that action.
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
