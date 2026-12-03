# Lexend, the dyslexic-friendly type face

Lexend is the face behind the Lexend entry in dose.wiki's font picker
(`data-font="lexend"`, `src/styles/font-type.css`). The dose.wiki build self-hosts
these committed WOFF2 files as the non-preloaded `dyslexicFont` (`--font-dyslexic`);
an untoggled reader fetches none of them. Effect Index offers no such picker and
registers nothing from here. No build-time or runtime Google Fonts request is required.

Obtained on the Titillium workflow (`../titillium-web/README.md`): the files are Google's
`latin` and `latin-ext` splits, downloaded from fonts.gstatic.com via
`https://fonts.googleapis.com/css2?family=Lexend:wght@400;600;700&display=swap` with a
woff2-capable User-Agent. Google serves Lexend as a single VARIABLE font (`wght` 100 to
900), so unlike Titillium one file per split covers every weight the sheets use
(400/600/700 under `base.css`'s `font-synthesis: none`), and each is registered with
`weight: "100 900"`.

The `latin` file goes through `next/font/local` with Google's `latin` `unicode-range` in
`declarations`. The `latin-ext` file is a hand-written `@font-face` on the same family
name with Google's `latin-ext` range (`supplementalFontFaces` in
`src/app/_fonts/dosewiki.ts`), because `next/font/local` cannot give each source its own
range. A reader fetches it only when the page contains latin-ext codepoints, such as
Polish or Czech letters.

Lexend has no italic. With synthesis off, italic runs render upright in the same face,
which suits the toggle's readability purpose.

Weights: variable 100 to 900, normal only. Licence: SIL Open Font License 1.1
(<https://fonts.google.com/specimen/Lexend/license>).
