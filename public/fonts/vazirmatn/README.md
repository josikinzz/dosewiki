# Vazirmatn, the Persian reading and display face

Vazirmatn is the Persian (`fa`) face applied to `:lang(fa)` elements via
`--font-persian` (`src/styles/font-type.css`). The dose.wiki build self-hosts this
committed WOFF2 variable font through `next/font/local` as `persianFont`
(`src/app/_fonts/dosewiki.ts`) with `preload: false`, so non-Persian pages
download zero bytes and Persian text renders in Vazirmatn on every platform
without runtime Google Fonts requests.

Only the `arabic` Unicode-range split (covering Perso-Arabic letters, Persian
punctuation, and ZWNJ) is committed, so Latin tokens inside Persian text (such
as substance names, dosages, and site names) seamlessly fall through to Inter.

Obtained from `@fontsource-variable/vazirmatn` v6.0.2 (`files/vazirmatn-arabic-wght-normal.woff2`).
Weights: variable 100 to 900, upright. Licence: SIL Open Font License 1.1, the
full text in `OFL.txt` beside this file
(<https://github.com/rastikerdar/vazirmatn/blob/master/OFL.txt>).
