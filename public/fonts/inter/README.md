# Inter, the body face

Inter is the reading face: the first family in `--font-family-standard-body`
(`src/styles/base.css`), which every body-text token resolves through. Until it was
committed here, `Inter` in that stack was only a name: a reader with Inter installed
locally got it, everyone else fell through to `system-ui`, so Firefox on Linux or Windows
rendered the site in whatever the OS default sans is. The dose.wiki build self-hosts these
committed WOFF2 files, so the face is the same on every platform. Effect Index sets
everything in Titillium and registers nothing from here. No build-time or runtime Google
Fonts request is required.

Obtained on the Titillium workflow (`../titillium-web/README.md`): the files are Google's
`latin` and `latin-ext` splits, downloaded from fonts.gstatic.com via
`https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap`
with a woff2-capable User-Agent. Google serves Inter 4 as two VARIABLE fonts, one upright
and one italic, each carrying `wght` 100 to 900 and `opsz` 14 to 32, so one file per
style and split covers every weight the sheets ask for under `base.css`'s
`font-synthesis: none`.

How the splits are registered (`src/app/_fonts/dosewiki.ts`):

- `inter-variable-normal-latin.woff2` goes through `next/font/local` as `bodyFont`
  (`--font-body`) and is the only preloaded Inter file. It carries Google's `latin`
  `unicode-range` through `declarations`.
- The italic `latin` file and both `latin-ext` files are hand-written `@font-face` rules
  on the same family name (`supplementalFontFaces`, rendered in the root layout's
  `<head>`), each with Google's `unicode-range` for its split. `next/font/local` applies
  one set of descriptors to every source, so it cannot carry a different range per file.

The browser fetches a `latin-ext` file only when a page contains a codepoint from that
range. Without these files, Polish and Czech letters (ą ę ł ń ś ź ż, ě š č ř ž ů ...)
fell back glyph by glyph to another font.

Weights: variable 100 to 900, normal and italic. Version 4.001. Licence: SIL Open Font
License 1.1, the full text in `OFL.txt` beside these files
(<https://github.com/rsms/inter/blob/master/LICENSE.txt>).
