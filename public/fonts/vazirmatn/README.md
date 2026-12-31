# Vazirmatn Farsi-Digits Non-Latin, the Persian reading and display face

Vazirmatn FD NL (`Farsi-Digits-Non-Latin`) is the Persian (`fa`) face applied to
`:lang(fa)` elements via `--font-persian` (`src/styles/font-type.css`). The
dose.wiki build self-hosts these committed WOFF2 weights through
`next/font/local` as `persianFont` (`src/app/_fonts/dosewiki.ts`) with
`preload: false`, so non-Persian pages download zero bytes and Persian text
renders in Vazirmatn on every platform without runtime Google Fonts requests.

The `Farsi-Digits-Non-Latin` build maps ASCII digits `0`–`9` (`U+0030`–`U+0039`)
to Persian numerals (`۰`–`۹`) so canonical ASCII numbers in dosages, durations,
dates, and prose render naturally for Persian readers without mutating the
underlying data, while omitting Latin letters so Latin tokens seamlessly fall
through to Inter. Explicit `:lang(en)` elements inside Persian pages reset to
Inter so chemical formulas and English glossary terms keep Western digits.

Obtained from `rastikerdar/vazirmatn` v33.003
(`misc/Farsi-Digits-Non-Latin/fonts/webfonts/Vazirmatn-FD-NL-{Regular,Medium,SemiBold,Bold}.woff2`).
Weights: 400, 500, 600, 700, upright. Licence: SIL Open Font License 1.1, the
full text in `OFL.txt` beside this file
(<https://github.com/rastikerdar/vazirmatn/blob/master/OFL.txt>).
