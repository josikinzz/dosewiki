# Titillium Web — Pro visual style faces

Titillium Web is the Pro visual style's display and body face. Both publication builds
self-host these committed WOFF2 files through `next/font/local`: Effect Index uses them
as its always-on `siteFont`, while dose.wiki registers them as the optional, non-preloaded
`proFont`. No build-time or runtime Google Fonts request is required.

The Theme Lab also exposes Titillium Web as a Fun-palette font choice. It loads the same
files through stable public URLs only after an editor selects the face.

Google's `latin` and `latin-ext` subsets are committed here, for 400/600/700 normal and
400 italic. Both application font modules (`src/app/_fonts/dosewiki.ts` and
`src/app/_fonts/effectindex.ts`) register the `latin` files through `next/font/local`
with Google's `latin` `unicode-range` in `declarations`, and the `latin-ext` files as
hand-written `@font-face` rules on the same family name with the `latin-ext` range
(`supplementalFontFaces`, rendered in the root layout's `<head>`). `next/font/local`
applies one set of descriptors to every source, so it cannot carry a per-file range. A
reader fetches a `latin-ext` file only when the page contains one of its codepoints, such
as Polish or Czech letters, which otherwise fell back glyph by glyph to another font. The
Theme Lab registers both subsets with their matching `unicode-range` values from
`src/features/theme-lab/paletteTokensFonts.ts`.

The fallback metrics in that face table keep the lazy Theme Lab swap from reflowing the
page. The application path receives equivalent metric-matched fallbacks from `next/font`.

Weights: 400/600/700 normal, 400 italic. Licence: SIL Open Font License 1.1
(<https://fonts.google.com/specimen/Titillium+Web/license>).
