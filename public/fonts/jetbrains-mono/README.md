# JetBrains Mono, a font picker option

JetBrains Mono is the face behind the JetBrains Mono entry in dose.wiki's font picker
(`data-font="jetbrains-mono"`, `src/styles/font-type.css`). The dose.wiki build
self-hosts these committed WOFF2 files as the non-preloaded `monoFont`
(`--font-jetbrains-mono`, `src/app/_fonts/dosewiki.ts`); a reader who has not picked it
fetches none of them. Effect Index offers no font picker and registers nothing from here.
No build-time or runtime Google Fonts request is required.

Obtained on the Titillium workflow (`../titillium-web/README.md`): the files are Google's
`latin` and `latin-ext` splits, downloaded from fonts.gstatic.com via
`https://fonts.googleapis.com/css2?family=JetBrains+Mono:ital,wght@0,100..800;1,100..800&display=swap`
with a woff2-capable User-Agent. Google serves JetBrains Mono as two VARIABLE fonts, one
upright and one italic, each carrying `wght` 100 to 800, so one file per style and split
covers every weight the sheets use under `base.css`'s `font-synthesis: none`.

The `latin` files go through `next/font/local` with Google's `latin` `unicode-range` in
`declarations`. The `latin-ext` files are hand-written `@font-face` rules on the same
family name with Google's `latin-ext` range (`supplementalFontFaces`), because
`next/font/local` cannot give each source its own range. A reader fetches them only when
the page contains latin-ext codepoints, such as Polish or Czech letters.

Weights: variable 100 to 800, normal and italic. Version 2.211. Licence: SIL Open Font
License 1.1, the full text in `OFL.txt` beside these files
(<https://github.com/JetBrains/JetBrainsMono/blob/master/OFL.txt>).
